import { GLOSSARY_CSS, GUIDE_CSS, MERMAID_CSS } from './guideCss';
import { GLOSSARY_SETUP, GUIDE_CLIENT_SCRIPT, MERMAID_SETUP, SQL_SETUP } from './guideScripts';
import { escapeHtml, icon, mascot } from './html';

export type PageOptions = { cspSource: string; mermaidSrc: string; nonce: string };

export function diagramPageHtml(page: PageOptions, source: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${page.cspSource} data:; style-src ${page.cspSource} 'unsafe-inline'; script-src 'nonce-${page.nonce}'; font-src ${page.cspSource};">
<style>
  body { margin: 0; padding: 24px; font-family: var(--vscode-font-family); color: var(--vscode-foreground); background: var(--vscode-editor-background); }
  ${MERMAID_CSS}
  .mermaid-view { cursor: default; background: transparent; }
  .mermaid-view svg { max-width: none; }
</style>
</head>
<body>
  <div id="root"><div class="mermaid-block"><pre class="mermaid-source">${escapeHtml(source)}</pre></div></div>
  <script nonce="${page.nonce}" src="${page.mermaidSrc}"></script>
  <script nonce="${page.nonce}">
    ${MERMAID_SETUP}
    renderDiagrams(document.getElementById('root'));
  </script>
</body>
</html>`;
}

export function guidePageHtml(page: PageOptions): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${page.cspSource} https: data:; style-src ${page.cspSource} 'unsafe-inline'; script-src 'nonce-${page.nonce}'; font-src ${page.cspSource};">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  ${MERMAID_CSS}
  ${GLOSSARY_CSS}
  ${GUIDE_CSS}
</style>
</head>
<body>
  <header class="brand-bar" aria-label="Braniac">
    <span class="brand-mascot mascot-motion" data-motion="idle">${mascot()}</span>
    <span class="brand-name">Braniac</span>
    <span class="brand-points" id="brand-points" hidden></span>
    <button type="button" class="brand-settings" data-action="editProfile" title="Choose topics of interest" aria-label="Choose topics of interest">${icon('settings')}</button>
  </header>
  <main id="content"><p class="muted">Loading your tours…</p></main>
  <section class="plugin-cover" role="alert">
    <span class="plugin-cover-icon">${icon('plug')}</span>
    <h2>Braniac plugin is turned off</h2>
    <p>Claude Code can't send tours or answers to this sidebar until you turn it back on.</p>
    <p>In Claude Code, run</p>
    <code>/plugin enable braniac@braniac</code>
  </section>
  <form id="ask-bar" autocomplete="off" hidden>
    <input id="ask-input" type="text" placeholder="Ask Braniac about this step…" aria-label="Ask Braniac about this step" />
    <button id="ask-submit" type="submit">Ask</button>
  </form>
  <div id="term-tooltip" role="tooltip" hidden></div>
<script nonce="${page.nonce}" src="${page.mermaidSrc}"></script>
<script nonce="${page.nonce}">
  ${MERMAID_SETUP}
  ${GLOSSARY_SETUP}
  ${SQL_SETUP}
  ${GUIDE_CLIENT_SCRIPT}
</script>
</body>
</html>`;
}
