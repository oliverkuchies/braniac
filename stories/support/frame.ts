import { action } from 'storybook/actions';
import { diagramPageHtml, guidePageHtml, historyView, renderState } from '../../shared/guideHtml';
import type { PluginStatus } from '../../shared/protocol';
import type { HistoryScope, ProfileView } from '../../shared/guideHtml';
import type { HistorySession } from '../../shared/historyTypes';
import type { GuideState } from '../../shared/model';
import { renderMarkdown } from './markdown';
import { THEMES, THEME_KIND } from './themes';
import type { ThemeName } from './themes';

export type GuideScene = {
  state: GuideState;
  history: HistorySession[];
  historyScope?: HistoryScope;
  historyPage?: number;
  questionsPage?: number;
  view: ProfileView;
  plugin?: PluginStatus;
};

export type WebviewMessage = { type: string; [key: string]: unknown };

export type SceneController = (message: WebviewMessage, scene: GuideScene) => GuideScene | undefined;

export type FrameOptions = {
  theme: ThemeName;
  width: number;
  height: number;
};

const NONCE = 'storybook';
const logMessage = action('webview → extension');
let frameCount = 0;

function themeStyle(theme: ThemeName): string {
  const variables = Object.entries(THEMES[theme])
    .map(([name, value]) => `${name}: ${value};`)
    .join(' ');
  return `<style>html { ${variables} }</style>`;
}

function prepare(page: string, theme: ThemeName, frameId: string): string {
  const bridge = `<script nonce="${NONCE}">
    window.acquireVsCodeApi = () => ({
      postMessage: (message) => parent.postMessage({ braniacFrame: ${JSON.stringify(frameId)}, message }, '*'),
      getState: () => undefined,
      setState: () => undefined,
    });
  </script>`;
  return page
    .replace('<head>', `<head>${themeStyle(theme)}${bridge}`)
    .replace('<body>', `<body class="${THEME_KIND[theme]}">`);
}

function mermaidSrc(): string {
  return new URL('media/mermaid.min.js', window.location.href).toString();
}

function createFrame(options: FrameOptions, html: string): HTMLIFrameElement {
  const frame = document.createElement('iframe');
  frame.title = 'Braniac guide';
  frame.style.width = `${options.width}px`;
  frame.style.height = `${options.height}px`;
  frame.style.border = '1px solid rgba(128, 128, 128, 0.35)';
  frame.style.borderRadius = '6px';
  frame.style.display = 'block';
  frame.srcdoc = html;
  return frame;
}

export function guideFrame(scene: GuideScene, options: FrameOptions, controller?: SceneController): HTMLIFrameElement {
  const frameId = `braniac-${++frameCount}`;
  const page = guidePageHtml({ cspSource: "'self'", mermaidSrc: mermaidSrc(), nonce: NONCE });
  const frame = createFrame(options, prepare(page, options.theme, frameId));
  let current = scene;

  const render = async (scrollToTop: boolean) => {
    const html = await renderState(
      renderMarkdown,
      { ...current.state, questionsPage: current.questionsPage ?? 0 },
      historyView(current.history, current.historyScope ?? 'project', current.historyPage ?? 0),
      current.view,
    );
    frame.contentWindow?.postMessage(
      { type: 'render', html, glossary: current.state.glossary, plugin: current.plugin ?? 'enabled', scrollToTop },
      '*',
    );
  };

  const onMessage = (event: MessageEvent) => {
    if (!frame.isConnected) {
      window.removeEventListener('message', onMessage);
      return;
    }
    const data = event.data as { braniacFrame?: string; message?: WebviewMessage } | undefined;
    if (data?.braniacFrame !== frameId || !data.message) {
      return;
    }
    if (data.message.type === 'ready') {
      void render(true);
      return;
    }
    logMessage(data.message);
    if (data.message.type === 'historyScope' && (data.message.id === 'project' || data.message.id === 'all')) {
      current = { ...current, historyScope: data.message.id, historyPage: 0 };
      void render(false);
      return;
    }
    if (data.message.type === 'historyPage') {
      const page = Number(data.message.id);
      if (Number.isInteger(page) && page >= 0) {
        current = { ...current, historyPage: page };
        void render(false);
      }
      return;
    }
    if (data.message.type === 'questionsPage') {
      const page = Number(data.message.id);
      if (Number.isInteger(page) && page >= 0) {
        current = { ...current, questionsPage: page };
        void render(false);
      }
      return;
    }
    const next = controller?.(data.message, current);
    if (next) {
      current = next;
      void render(true);
    }
  };
  window.addEventListener('message', onMessage);
  return frame;
}

export function diagramFrame(source: string, options: FrameOptions): HTMLIFrameElement {
  const page = diagramPageHtml({ cspSource: "'self'", mermaidSrc: mermaidSrc(), nonce: NONCE }, source);
  return createFrame(options, prepare(page, options.theme, 'diagram'));
}

export async function frameDocument(canvas: HTMLElement, selector: string): Promise<Document> {
  for (let i = 0; i < 100; i++) {
    const document = canvas.querySelector('iframe')?.contentDocument;
    if (document?.querySelector(selector)) {
      return document;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`The Braniac guide never showed ${selector}`);
}
