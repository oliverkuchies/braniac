import { renderMarkdown } from './browserMarkdown';
import type { GuidePayload } from './host';
import { renderGuide } from './host';

type Theme = { isDark: boolean; variables: Record<string, string> };

type StateMessage = {
  type: 'braniacState';
  payload: GuidePayload & { theme?: Theme };
  scrollToTop?: boolean;
};

type DiagramMessage = {
  type: 'braniacDiagram';
  source: string;
  theme?: Theme;
};

type PluginMessage = {
  type: 'braniacPlugin';
  plugin: string;
};

type HostMessage = StateMessage | DiagramMessage | PluginMessage;

function applyTheme(theme: Theme | undefined): void {
  if (!theme) {
    return;
  }
  const root = document.documentElement;
  for (const [name, value] of Object.entries(theme.variables)) {
    root.style.setProperty(name, value);
  }
  if (theme.isDark) {
    document.body.className = 'vscode-dark';
    return;
  }
  document.body.className = 'vscode-light';
}

async function showState(message: StateMessage): Promise<void> {
  const payload = message.payload;
  applyTheme(payload.theme);
  const rendered = await renderGuide(renderMarkdown, payload);
  window.postMessage(
    {
      type: 'render',
      html: rendered.html,
      glossary: rendered.glossary,
      plugin: rendered.plugin,
      canAsk: payload.canAsk === true,
      askContext: payload.askContext,
      points: rendered.state.points,
      scrollToTop: message.scrollToTop === true,
    },
    '*',
  );
}

function showDiagram(message: DiagramMessage): void {
  applyTheme(message.theme);
  const content = document.getElementById('content');
  if (!content) {
    return;
  }
  content.replaceChildren();
  const block = document.createElement('div');
  block.className = 'mermaid-block';
  const source = document.createElement('pre');
  source.className = 'mermaid-source';
  source.textContent = message.source;
  block.append(source);
  content.append(block);
  const renderDiagrams = (window as unknown as { renderDiagrams?: (root: Element) => Promise<void> }).renderDiagrams;
  if (renderDiagrams) {
    void renderDiagrams(content);
  }
}

function handleMessage(event: MessageEvent): void {
  const message = event.data as HostMessage | undefined;
  if (!message) {
    return;
  }
  if (message.type === 'braniacState') {
    void showState(message);
    return;
  }
  if (message.type === 'braniacDiagram') {
    showDiagram(message);
    return;
  }
  if (message.type === 'braniacPlugin') {
    window.postMessage({ type: 'render', plugin: message.plugin }, '*');
  }
}

window.addEventListener('message', handleMessage);
