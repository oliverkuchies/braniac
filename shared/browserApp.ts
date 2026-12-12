import { renderMarkdown } from './browserMarkdown';
import { renderGuide } from './host';
import type { GuidePayload } from './host';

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
  for (const [name, value] of Object.entries(theme.variables)) {
    document.documentElement.style.setProperty(name, value);
  }
  document.body.className = theme.isDark ? 'vscode-dark' : 'vscode-light';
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

window.addEventListener('message', (event) => {
  const message = event.data as HostMessage | undefined;
  if (message?.type === 'braniacState') {
    void showState(message);
  } else if (message?.type === 'braniacDiagram') {
    showDiagram(message);
  } else if (message?.type === 'braniacPlugin') {
    window.postMessage({ type: 'render', plugin: message.plugin }, '*');
  }
});
