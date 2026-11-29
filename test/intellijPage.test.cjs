const assert = require('node:assert/strict');
const test = require('node:test');
const { guideTemplate } = require('../out/shared/intellij/page.js');

test('the IntelliJ page defines the host bridge before the Guide client uses it', () => {
  const html = guideTemplate();
  const bridge = html.indexOf('window.acquireVsCodeApi =');
  const client = html.indexOf('const vscode = acquireVsCodeApi();');
  assert.ok(bridge >= 0, 'the bridge should be inlined');
  assert.ok(client > bridge, 'the bridge must load before the Guide client');
  assert.match(html, /__BRANIAC_NONCE__/);
  assert.match(html, /__BRANIAC_MERMAID__/);
  assert.match(html, /src="guide\.js"/);
});
