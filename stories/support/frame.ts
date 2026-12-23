import { action } from 'storybook/actions';

import type { HistoryScope, ProfileView } from '../../shared/guideHtml';
import { diagramPageHtml, guidePageHtml, historyView, renderState } from '../../shared/guideHtml';
import type { HistorySession } from '../../shared/historyTypes';
import type { GuideState } from '../../shared/model';
import type { PluginStatus } from '../../shared/protocol';
import { renderMarkdown } from './markdown';
import type { ThemeName } from './themes';
import { THEME_KIND, THEMES } from './themes';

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

type FrameEventData = {
  braniacFrame?: string;
  message?: WebviewMessage;
};

type MessageAction = {
  scene: GuideScene;
  shouldRender: boolean;
  scrollToTop: boolean;
};

type RenderFn = (scrollToTop: boolean) => Promise<void>;

const NONCE = 'storybook';
const PROJECT_SCOPE: HistoryScope = 'project';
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

function questionsPageOf(scene: GuideScene): number {
  return scene.questionsPage ?? 0;
}

function historyScopeOf(scene: GuideScene): HistoryScope {
  return scene.historyScope ?? PROJECT_SCOPE;
}

function historyPageOf(scene: GuideScene): number {
  return scene.historyPage ?? 0;
}

function pluginOf(scene: GuideScene): PluginStatus {
  return scene.plugin ?? 'enabled';
}

function renderHistory(scene: GuideScene): ReturnType<typeof historyView> {
  const scope = historyScopeOf(scene);
  const page = historyPageOf(scene);
  return historyView(scene.history, scope, page);
}

function isHistoryScope(id: unknown): id is HistoryScope {
  if (id === PROJECT_SCOPE) {
    return true;
  }
  return id === 'all';
}

function pageFrom(id: unknown): number | undefined {
  const page = Number(id);
  if (Number.isInteger(page) && page >= 0) {
    return page;
  }
  return undefined;
}

function historyPageScene(scene: GuideScene, id: unknown): GuideScene {
  const page = pageFrom(id);
  if (page === undefined) {
    return scene;
  }
  return { ...scene, historyPage: page };
}

function questionsPageScene(scene: GuideScene, id: unknown): GuideScene {
  const page = pageFrom(id);
  if (page === undefined) {
    return scene;
  }
  return { ...scene, questionsPage: page };
}

function scopeAction(message: WebviewMessage, scene: GuideScene): MessageAction | undefined {
  if (message.type !== 'historyScope') {
    return undefined;
  }
  if (!isHistoryScope(message.id)) {
    return undefined;
  }
  const nextScene = { ...scene, historyScope: message.id, historyPage: 0 };
  return { scene: nextScene, shouldRender: true, scrollToTop: false };
}

function pageAction(message: WebviewMessage, scene: GuideScene): MessageAction | undefined {
  if (message.type === 'historyPage') {
    const nextScene = historyPageScene(scene, message.id);
    return { scene: nextScene, shouldRender: nextScene !== scene, scrollToTop: false };
  }
  if (message.type === 'questionsPage') {
    const nextScene = questionsPageScene(scene, message.id);
    return { scene: nextScene, shouldRender: nextScene !== scene, scrollToTop: false };
  }
  return undefined;
}

function resolveAction(
  message: WebviewMessage,
  scene: GuideScene,
  controller?: SceneController,
): MessageAction | undefined {
  const scopeResult = scopeAction(message, scene);
  if (scopeResult) {
    return scopeResult;
  }
  const pageResult = pageAction(message, scene);
  if (pageResult) {
    return pageResult;
  }
  if (!controller) {
    return undefined;
  }
  const next = controller(message, scene);
  if (!next) {
    return undefined;
  }
  return { scene: next, shouldRender: true, scrollToTop: true };
}

function frameMessage(event: MessageEvent, frameId: string): WebviewMessage | undefined {
  const data = event.data as FrameEventData | undefined;
  if (data?.braniacFrame !== frameId || !data.message) {
    return undefined;
  }
  return data.message;
}

function renderAction(action: MessageAction, render: RenderFn): void {
  if (action.shouldRender) {
    void render(action.scrollToTop);
  }
}

export function guideFrame(scene: GuideScene, options: FrameOptions, controller?: SceneController): HTMLIFrameElement {
  const frameId = `braniac-${++frameCount}`;
  const page = guidePageHtml({ cspSource: "'self'", mermaidSrc: mermaidSrc(), nonce: NONCE });
  const preparedPage = prepare(page, options.theme, frameId);
  const frame = createFrame(options, preparedPage);
  let current = scene;

  const render = async (scrollToTop: boolean) => {
    const state = { ...current.state, questionsPage: questionsPageOf(current) };
    const history = renderHistory(current);
    const html = await renderState(renderMarkdown, state, history, current.view);
    const plugin = pluginOf(current);
    frame.contentWindow?.postMessage(
      {
        type: 'render',
        html,
        glossary: current.state.glossary,
        plugin,
        canAsk: current.state.canAsk && plugin !== 'disabled',
        askContext: current.state.askContext,
        points: current.state.points,
        scrollToTop,
      },
      '*',
    );
  };

  const onMessage = (event: MessageEvent) => {
    if (!frame.isConnected) {
      window.removeEventListener('message', onMessage);
      return;
    }
    const message = frameMessage(event, frameId);
    if (!message) {
      return;
    }
    if (message.type === 'ready') {
      void render(true);
      return;
    }
    logMessage(message);
    const nextAction = resolveAction(message, current, controller);
    if (!nextAction) {
      return;
    }
    current = nextAction.scene;
    renderAction(nextAction, render);
  };
  window.addEventListener('message', onMessage);
  return frame;
}

export function diagramFrame(source: string, options: FrameOptions): HTMLIFrameElement {
  const page = diagramPageHtml({ cspSource: "'self'", mermaidSrc: mermaidSrc(), nonce: NONCE }, source);
  const preparedPage = prepare(page, options.theme, 'diagram');
  return createFrame(options, preparedPage);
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
