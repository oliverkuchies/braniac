const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { LearningStore } = require('../out/shared/learningStore.js');
const { QuizSession, STALE_CHECK_TEXT } = require('../out/shared/quizSession.js');
const { recallItemsFor } = require('../out/shared/recall.js');

const SETTINGS = { enabled: true, questions: 3 };

function tour(overrides = {}) {
  return {
    id: 'tour-now',
    sessionId: 'session-now',
    title: 'Upload limits',
    createdAt: 1,
    steps: [
      { file: '/repo/upload.ts', line: 3, endLine: 6, code: 'if (size > max) {', what: 'Rejects big files.' },
      { file: '/repo/upload.ts', line: 10, endLine: 12, code: 'await store(file);', what: 'Stores it.' },
    ],
    recall: [
      { question: 'What happens to a file over the limit?', answer: 'It is rejected with 413.', step: 0 },
      { question: 'Why await the store call?', answer: 'So a failed write reaches the caller.', step: 1 },
      { question: 'What would break without the size check?', answer: 'Huge uploads fill the disk.', step: 0 },
      { question: 'How does this help your API design goal?', answer: 'It shows limits belong at the edge.', step: 1 },
    ],
    ...overrides,
  };
}

async function withSession(run, options = {}) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'braniac-quiz-'));
  const learning = new LearningStore(path.join(home, 'learning.json'), () => undefined);
  const written = [];
  const exchanges = [];
  const quiz = new QuizSession({
    learning,
    writeQuestion: async (sessionId, question) => {
      written.push({ sessionId, question });
    },
    onChange: () => undefined,
    exchanges: () => exchanges,
    graderSession: () => options.grader,
    checkTimeoutMs: options.checkTimeoutMs,
  });
  try {
    return await run({ quiz, learning, written, exchanges });
  } finally {
    quiz.dispose();
    learning.dispose();
    await fs.rm(home, { recursive: true, force: true });
  }
}

function answer(id, verdict, text = 'Feedback.') {
  return { id: `answer-${Date.now()}`, text, at: Date.now(), activity: { id, verdict } };
}

test('keeps a quick check answered during the tour in the quiz and marks it', async () => {
  await withSession(async ({ quiz, written }) => {
    quiz.reset(tour());
    const quick = quiz.quickCheck(1);
    assert.equal(quick.question, 'Why await the store call?');

    await quiz.check(quick.id, 'Errors reach the caller.');
    assert.equal(written.length, 1);
    assert.equal(written[0].sessionId, 'session-now');
    assert.equal(written[0].question.activity.kind, 'recall');
    assert.equal(quiz.quickCheck(1).feedback.pending, true);

    await quiz.onAnswer('session-now', answer(quick.id, 'correct'));
    assert.equal(quiz.quickCheck(1).checked, true);

    await quiz.startQuiz({ enabled: true, questions: 1 });
    const state = quiz.state();
    assert.deepEqual(
      state.items.map((item) => item.id),
      [quick.id],
    );
    assert.equal(state.items[0].answeredEarly, true);
    assert.equal(state.items[0].checked, true);
    assert.equal(state.reward.completed, true);
  });
});

test('asks first about steps the reader asked Braniac about and passes the question on', async () => {
  await withSession(async ({ quiz, written, exchanges }) => {
    exchanges.push({ id: 'q', question: 'Why is this awaited?', step: 1, isPending: false, isStale: false });
    quiz.reset(tour());
    await quiz.startQuiz({ enabled: true, questions: 2 });
    const state = quiz.state();

    assert.deepEqual(
      state.items.map((item) => item.question),
      ['Why await the store call?', 'How does this help your API design goal?'],
    );

    await quiz.check(state.items[0].id, 'So errors surface.');
    assert.deepEqual(written[0].question.asked, ['Why is this awaited?']);
  });
});

test('keeps a close answer open without costing anything', async () => {
  await withSession(async ({ quiz, learning }) => {
    quiz.reset(tour());
    await quiz.startQuiz(SETTINGS);
    const item = quiz.state().items[0];

    await quiz.check(item.id, 'It is rejected.');
    await quiz.onAnswer('session-now', answer(item.id, 'close', 'Right idea, which status?'));
    let view = quiz.state().items[0];
    assert.equal(view.checked, false);
    assert.equal(view.feedback.verdict, 'close');
    assert.equal(learning.points().total, 0);

    await quiz.check(item.id, 'Rejected with 413.');
    await quiz.onAnswer('session-now', answer(item.id, 'correct'));
    view = quiz.state().items[0];
    assert.equal(view.checked, true);
    assert.equal(view.lastRating, 'shaky');
    assert.equal(learning.points().total, 1);
  });
});

test('ignores a verdict from a session it did not ask', async () => {
  await withSession(async ({ quiz }) => {
    quiz.reset(tour());
    await quiz.startQuiz(SETTINGS);
    const item = quiz.state().items[0];
    await quiz.check(item.id, 'It is rejected.');

    assert.equal(await quiz.onAnswer('someone-else', answer(item.id, 'correct')), true);
    assert.equal(quiz.state().items[0].checked, false);
    assert.equal(quiz.state().items[0].feedback.pending, true);
  });
});

test('stops waiting when Claude does not reply and lets the reader rate it', async () => {
  await withSession(
    async ({ quiz }) => {
      quiz.reset(tour());
      await quiz.startQuiz(SETTINGS);
      const item = quiz.state().items[0];
      await quiz.check(item.id, 'It is rejected.');
      await new Promise((resolve) => setTimeout(resolve, 40));

      let view = quiz.state().items[0];
      assert.equal(view.feedback.pending, false);
      assert.equal(view.feedback.stale, true);
      assert.equal(view.feedback.text, STALE_CHECK_TEXT);

      await quiz.rate(item.id, 'It is rejected.', 'shaky');
      view = quiz.state().items[0];
      assert.equal(view.checked, true);
      assert.equal(view.lastRating, 'shaky');
    },
    { checkTimeoutMs: 10 },
  );
});

test('skips a quiz at no cost', async () => {
  await withSession(async ({ quiz, learning }) => {
    quiz.reset(tour());
    await quiz.startQuiz(SETTINGS);
    await quiz.skip();
    assert.equal(quiz.state().reward.skipped, true);
    assert.equal(learning.points().total, 0);
  });
});
