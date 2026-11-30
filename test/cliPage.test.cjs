const assert = require('node:assert/strict');
const test = require('node:test');
const { cliPageHtml } = require('../out/shared/cli/page.js');

const page = {
  nonce: 'test-nonce',
  theme: 'dark',
  mermaidSrc: '/assets/mermaid.min.js',
  guideSrc: '/assets/guide.js',
};

test('the CLI page wires the server bridge before the Guide client', () => {
  const html = cliPageHtml(page);
  const bridge = html.indexOf('window.acquireVsCodeApi =');
  const guide = html.indexOf('src="/assets/guide.js"');
  const client = html.indexOf('const vscode = acquireVsCodeApi();');
  assert.ok(bridge >= 0, 'the bridge should be inlined');
  assert.ok(guide > bridge, 'the renderer should load after the bridge');
  assert.ok(client > guide, 'the renderer must load before the Guide client posts ready');
  assert.match(html, /data-theme="dark"/);
  assert.match(html, /connect-src 'self'/);
  assert.match(html, /<title>Braniac Guide<\/title>/);
  assert.match(html, /id="ask-bar"/);
  assert.match(html, /new EventSource\('\/events'\)/);
  assert.match(html, /id="theme-toggle"/);
  assert.match(html, /type: 'theme', theme: themeName\(\)/);
  assert.match(html, /window.resetDiagrams/);
});

test('the CLI page helps light and auto themes and the diagram overlay', () => {
  const light = cliPageHtml({ ...page, theme: 'light' });
  assert.match(light, /data-theme="light"/);
  const auto = cliPageHtml({ ...page, theme: 'auto' });
  assert.match(auto, /data-theme="auto"/);
  assert.match(auto, /prefers-color-scheme: light/);
  assert.match(auto, /id="diagram-overlay"/);
});
