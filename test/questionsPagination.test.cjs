const assert = require('node:assert/strict');
const test = require('node:test');

const { QUESTIONS_PAGE_SIZE, questionsView } = require('../out/shared/guideHtml.js');
const { renderGuide } = require('../out/shared/host.js');

const md = async (text) => text;

function question(index, sessionId = 'session-1') {
  return {
    id: `q${index}`,
    sessionId,
    question: `Question ${index}`,
    answer: `Answer ${index}`,
    isPending: false,
    isStale: false,
  };
}

function tour() {
  return {
    sessionId: 'session-1',
    id: 'tour-1',
    title: 'A tour',
    createdAt: 0,
    steps: [{ file: '/repo/a.ts', line: 0, what: 'Does a thing.', code: 'const a = 1;' }],
  };
}

test('questionsView pages through a session newest first', () => {
  const exchanges = Array.from({ length: 12 }, (_, index) => question(index));
  const first = questionsView(exchanges, 0, 'session-1');
  assert.equal(first.page, 0);
  assert.equal(first.pageCount, 3);
  assert.equal(first.pageSize, QUESTIONS_PAGE_SIZE);
  assert.equal(first.total, 12);
  assert.deepEqual(
    first.exchanges.map((exchange) => exchange.id),
    ['q11', 'q10', 'q9', 'q8', 'q7'],
  );

  const last = questionsView(exchanges, 2, 'session-1');
  assert.equal(last.page, 2);
  assert.deepEqual(
    last.exchanges.map((exchange) => exchange.id),
    ['q1', 'q0'],
  );
});

test('questionsView clamps pages outside the range', () => {
  const exchanges = Array.from({ length: 12 }, (_, index) => question(index));
  assert.equal(questionsView(exchanges, 99, 'session-1').page, 2);
  assert.equal(questionsView(exchanges, -4, 'session-1').page, 0);
  assert.equal(questionsView(exchanges, Number.NaN, 'session-1').page, 0);
  assert.equal(questionsView(exchanges, 1.8, 'session-1').page, 1);
  assert.equal(questionsView([], 9, 'session-1').page, 0);
});

test('questionsView only counts questions from the session', () => {
  const exchanges = [
    question(1, 'session-1'),
    question(2, 'session-2'),
    { ...question(3, 'session-1'), question: undefined, answer: 'An update.' },
    question(4, 'session-1'),
  ];
  const view = questionsView(exchanges, 0, 'session-1');
  assert.equal(view.total, 2);
  assert.deepEqual(
    view.exchanges.map((exchange) => exchange.id),
    ['q4', 'q1'],
  );
});

test('renderGuide shows one page of questions with a pager', async () => {
  const rendered = await renderGuide(md, {
    onboardingDismissed: true,
    tour: tour(),
    questionsPage: 1,
    exchanges: Array.from({ length: 12 }, (_, index) => question(index)),
  });
  assert.match(rendered.html, /qa-pager/);
  assert.match(rendered.html, /6–10 of 12/);
  assert.match(rendered.html, /data-action="questionsPage" data-id="0"/);
  assert.match(rendered.html, /data-action="questionsPage" data-id="2"/);
  assert.match(rendered.html, /Question 6/);
  assert.doesNotMatch(rendered.html, /Question 11/);
  assert.doesNotMatch(rendered.html, /Question 1</);
});

test('renderGuide hides the pager when every question fits on one page', async () => {
  const rendered = await renderGuide(md, {
    onboardingDismissed: true,
    tour: tour(),
    exchanges: [question(0), question(1)],
  });
  assert.doesNotMatch(rendered.html, /qa-pager/);
  assert.match(rendered.html, /Question 1/);
});

test('renderGuide hides questions from other sessions and without an active tour', async () => {
  const exchanges = [question(1), question(2, 'session-2')];
  const playing = await renderGuide(md, { onboardingDismissed: true, tour: tour(), exchanges });
  assert.match(playing.html, /Question 1/);
  assert.doesNotMatch(playing.html, /Question 2/);

  const idle = await renderGuide(md, { onboardingDismissed: true, exchanges });
  assert.doesNotMatch(idle.html, /<h4>Questions<\/h4>/);
  assert.doesNotMatch(idle.html, /Question 1/);
});
