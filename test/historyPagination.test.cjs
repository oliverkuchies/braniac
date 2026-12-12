const assert = require('node:assert/strict');
const test = require('node:test');

const { HISTORY_PAGE_SIZE, historyView } = require('../out/shared/guideHtml.js');
const { renderGuide } = require('../out/shared/host.js');

function sessions(count) {
  return Array.from({ length: count }, (_, index) => ({
    key: `session-${index}`,
    sessionId: `session-${index}`,
    isInProject: index % 3 !== 0,
    title: `Session ${index + 1}`,
    startedAt: index,
    updatedAt: index,
    tours: [],
  }));
}

const md = async (text) => text;

test('historyView pages through every session in scope', () => {
  const all = sessions(12);
  const first = historyView(all, 'all');
  assert.equal(first.page, 0);
  assert.equal(first.pageCount, 3);
  assert.equal(first.pageSize, HISTORY_PAGE_SIZE);
  assert.equal(first.total, 12);
  assert.deepEqual(first.sessions.map((session) => session.sessionId), ['session-0', 'session-1', 'session-2', 'session-3', 'session-4']);

  const last = historyView(all, 'all', 2);
  assert.equal(last.page, 2);
  assert.deepEqual(last.sessions.map((session) => session.sessionId), ['session-10', 'session-11']);
});

test('historyView clamps pages outside the range', () => {
  const all = sessions(12);
  assert.equal(historyView(all, 'all', 99).page, 2);
  assert.equal(historyView(all, 'all', -4).page, 0);
  assert.equal(historyView(all, 'all', Number.NaN).page, 0);
  assert.equal(historyView(all, 'all', 1.8).page, 1);
  assert.equal(historyView(all, 'project', 99).sessions.length > 0, true);
});

test('historyView pages within the project scope', () => {
  const all = sessions(12);
  const view = historyView(all, 'project', 0);
  assert.equal(view.total, 8);
  assert.equal(view.pageCount, 2);
  assert.equal(view.otherCount, 4);
  assert.deepEqual(view.sessions.map((session) => session.sessionId), [
    'session-1',
    'session-2',
    'session-4',
    'session-5',
    'session-7',
  ]);
});

test('renderGuide shows one page of sessions with a pager', async () => {
  const rendered = await renderGuide(md, {
    onboardingDismissed: true,
    history: sessions(12),
    historyScope: 'all',
    historyPage: 1,
  });
  assert.match(rendered.html, /history-pager/);
  assert.match(rendered.html, /6–10 of 12/);
  assert.match(rendered.html, /data-action="historyPage" data-id="0"/);
  assert.match(rendered.html, /data-action="historyPage" data-id="2"/);
  assert.match(rendered.html, /Session 6/);
  assert.doesNotMatch(rendered.html, /Session 1</);
  assert.doesNotMatch(rendered.html, /Session 12/);
});

test('renderGuide hides the pager when everything fits on one page', async () => {
  const rendered = await renderGuide(md, {
    onboardingDismissed: true,
    history: sessions(3),
    historyScope: 'all',
  });
  assert.doesNotMatch(rendered.html, /history-pager/);
});
