const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { activityId, activityItemsFor, normalizeLearning } = require('../out/shared/recall.js');
const { activityView, askedSteps, planQuiz, questionsForStep } = require('../out/shared/activities.js');
const { LearningStore } = require('../out/shared/learningStore.js');

const STEP = {
  file: '/repo/retry.ts',
  line: 3,
  endLine: 5,
  code: 'for (;;) {}',
  source: 'for (;;) {\n  retry();\n}',
  what: 'Loops.',
};

function activity(id, kind, payload, step = 0) {
  return { id, kind, prompt: `Prompt ${id}`, explain: `Because ${id}.`, step, payload };
}

function tour(overrides = {}) {
  return {
    id: 'tour-1',
    sessionId: 'session-1',
    title: 'Retry logic',
    createdAt: 1,
    steps: [STEP, { ...STEP, line: 10 }],
    recall: [
      { question: 'Q1?', answer: 'A1.', step: 0 },
      { question: 'Q2?', answer: 'A2.', step: 0 },
      { question: 'Q3?', answer: 'A3.', step: 1 },
      { question: 'Q4?', answer: 'A4.', step: 1 },
      { question: 'Q5?', answer: 'A5.', step: 1 },
    ],
    activities: [
      activity('flow', 'order-flow', {
        nodes: [
          { id: 'a', label: 'validate' },
          { id: 'b', label: 'write' },
        ],
        edges: [['a', 'b']],
        answer: ['a', 'b'],
      }),
      activity('gap', 'cloze', { code: 'if (___) {}', answer: 'ok' }),
      activity('cost', 'cost-check', { code: 'for (;;) {}', answer: { time: 'O(n)', space: 'O(1)' } }),
      activity('break', 'what-breaks', { code: 'retry();', change: 'Removed the guard.', answer: 'It loops.' }),
    ],
    ...overrides,
  };
}

test('builds activity items with the step context and a stable id', () => {
  const now = 1_000_000;
  const items = activityItemsFor(tour(), now);

  assert.equal(items.length, 4);
  assert.equal(items[0].id, activityId('session-1', 'tour-1', 'flow'));
  assert.equal(items[0].kind, 'activity');
  assert.equal(items[0].question, 'Prompt flow');
  assert.equal(items[0].answer, 'Because flow.');
  assert.equal(items[0].file, '/repo/retry.ts');
  assert.equal(items[0].code, 'for (;;) {\n  retry();\n}');
});

test('normalises the activity kind and drops malformed items', () => {
  const learning = normalizeLearning({
    version: 1,
    items: {
      activity: {
        sessionId: 's',
        tourId: 't',
        kind: 'activity',
        question: 'Q?',
        answer: 'A.',
      },
      legacy: { sessionId: 's', tourId: 't', question: 'Q?', answer: 'A.' },
      broken: { sessionId: 's', tourId: 't', kind: 'activity', question: 'Q?' },
    },
  });

  assert.deepEqual(Object.keys(learning.items), ['activity', 'legacy']);
  assert.equal(learning.items.activity.kind, 'activity');
  assert.equal(learning.items.legacy.kind, 'recall');
});

test('substitutes activities for recall one-for-one on a three-question quiz', () => {
  const plan = planQuiz(tour(), 3);

  assert.equal(plan.activities.length, 2);
  assert.equal(plan.recall.length, 1);
  assert.equal(plan.activities.length + plan.recall.length, 3);
  assert.equal(plan.activityItems.length, 2);
});

test('allows up to four activities on a five-question quiz and keeps one recall', () => {
  const plan = planQuiz(tour(), 5);

  assert.equal(plan.activities.length, 4);
  assert.equal(plan.recall.length, 1);
  assert.equal(plan.activities.length + plan.recall.length, 5);
});

test('does not repeat an activity kind in one quiz', () => {
  const repeated = tour({
    activities: [
      activity('a1', 'cloze', { code: 'a ___ b', answer: 'x' }),
      activity('a2', 'cloze', { code: 'c ___ d', answer: 'y' }),
      activity('a3', 'cloze', { code: 'e ___ f', answer: 'z' }),
    ],
  });
  const plan = planQuiz(repeated, 3);

  assert.deepEqual(
    plan.activities.map((item) => item.id),
    ['a1'],
  );
  assert.equal(plan.recall.length, 2);
});

test('keeps the authored activity order', () => {
  const plan = planQuiz(tour(), 3);

  assert.deepEqual(
    plan.activities.map((item) => item.id),
    ['flow', 'gap'],
  );
});

test('asks first about the steps the reader asked Braniac about', () => {
  const plan = planQuiz(tour({ activities: [] }), 3, 0, { asked: new Set([1]) });

  assert.deepEqual(
    plan.recall.map((item) => item.question),
    ['Q3?', 'Q4?', 'Q5?'],
  );
});

test('puts an activity on an asked-about step ahead of authored order', () => {
  const plan = planQuiz(
    tour({
      activities: [
        activity(
          'flow',
          'order-flow',
          {
            nodes: [
              { id: 'a', label: 'a' },
              { id: 'b', label: 'b' },
            ],
            edges: [],
            answer: ['a', 'b'],
          },
          0,
        ),
        activity('gap', 'cloze', { code: 'if (___) {}', answer: 'ok' }, 0),
        activity('cost', 'cost-check', { code: 'x', answer: { time: 'O(n)', space: 'O(1)' } }, 1),
      ],
    }),
    3,
    0,
    { asked: new Set([1]) },
  );

  assert.deepEqual(
    plan.activities.map((item) => item.id),
    ['cost', 'flow'],
  );
});

test('always keeps questions the reader already answered as quick checks', () => {
  const answered = new Set(['session-1:tour-1:3', 'session-1:tour-1:4']);
  const plan = planQuiz(tour(), 3, 0, { answered });

  assert.deepEqual(
    plan.recall.map((item) => item.id),
    ['session-1:tour-1:3', 'session-1:tour-1:4'],
  );
  assert.equal(plan.activities.length, 1);
});

test('maps sidebar questions to steps by step index or by line range', () => {
  const exchanges = [
    { id: 'a', question: 'Why loop?', step: 0, isPending: false, isStale: false },
    { id: 'b', question: 'What is line 11?', file: '/repo/retry.ts', line: 11, isPending: false, isStale: false },
    {
      id: 'c',
      answer: 'An update without a question.',
      file: '/repo/retry.ts',
      line: 3,
      isPending: false,
      isStale: false,
    },
  ];

  const spread = tour({ steps: [STEP, { ...STEP, line: 10, endLine: 12 }] });

  assert.deepEqual([...askedSteps(spread, exchanges)].sort(), [0, 1]);
  assert.deepEqual(questionsForStep(spread, exchanges, 1), ['What is line 11?']);
  assert.deepEqual(questionsForStep(spread, exchanges, undefined), []);
});

test('falls back to recall when the tour has no activities', () => {
  const plan = planQuiz(tour({ activities: [] }), 3);

  assert.equal(plan.activities.length, 0);
  assert.equal(plan.recall.length, 3);
});

test('fills with activities when a tour has no recall questions', () => {
  const plan = planQuiz(tour({ recall: [] }), 3);

  assert.equal(plan.activities.length, 3);
  assert.equal(plan.recall.length, 0);
});

test('builds an order-flow view with a shuffled start and the real answer', () => {
  const items = activityItemsFor(tour());
  const view = activityView(tour().activities[0], items[0]);

  assert.equal(view.kind, 'order-flow');
  assert.equal(view.recallId, activityId('session-1', 'tour-1', 'flow'));
  assert.equal(view.where, 'retry.ts · lines 3–5');
  assert.deepEqual(view.payload.answer, ['a', 'b']);
  assert.notDeepEqual(view.payload.start, view.payload.answer);
  assert.deepEqual([...view.payload.start].sort(), ['a', 'b']);
});

test('builds cost-check options that include the authored answer', () => {
  const items = activityItemsFor(tour());
  const view = activityView(tour().activities[2], items[2]);

  assert.equal(view.kind, 'cost-check');
  assert.ok(view.payload.timeOptions.includes('O(n)'));
  assert.ok(view.payload.spaceOptions.includes('O(1)'));
});

test('derives clickable options for every sql-build clause from the answer', () => {
  const sqlActivity = activity('sql', 'sql-build', {
    answer: "SELECT id FROM jobs WHERE status = 'pending' ORDER BY id FOR UPDATE",
  });
  const items = activityItemsFor(tour({ activities: [sqlActivity] }));
  const view = activityView(sqlActivity, items[0]);

  assert.equal(view.kind, 'sql-build');
  const clauses = view.payload.clauses;
  assert.deepEqual(
    clauses.map((clause) => clause.term),
    ['SELECT', 'FROM', 'WHERE', 'ORDER BY', 'FOR UPDATE'],
  );
  assert.ok(clauses[0].options.includes('id'));
  assert.ok(clauses[1].options.includes('jobs'));
  assert.ok(clauses[2].options.includes("status = 'pending'"));
  assert.equal(clauses[0].answer, 'id');
  assert.equal(clauses[2].answer, "status = 'pending'");
  assert.equal(clauses[4].options, undefined);
  assert.equal(clauses[4].answer, undefined);
  for (const clause of clauses) {
    assert.ok(clause.keywordOptions.includes(clause.term));
    assert.ok(clause.keywordOptions.length > 1);
    assert.equal(new Set(clause.keywordOptions).size, clause.keywordOptions.length);
  }
});

test('fills author sql-build clauses with options derived from the answer', () => {
  const sqlActivity = activity('sql2', 'sql-build', {
    answer: 'SELECT u.name FROM users u JOIN orders o ON o.user_id = u.id',
    clauses: [{ term: 'SELECT' }, { term: 'FROM' }, { term: 'JOIN' }],
  });
  const items = activityItemsFor(tour({ activities: [sqlActivity] }));
  const view = activityView(sqlActivity, items[0]);

  assert.equal(view.payload.clauses.length, 3);
  assert.ok(view.payload.clauses[0].options.includes('u.name'));
  assert.ok(view.payload.clauses[1].options.includes('users u'));
  assert.ok(view.payload.clauses[2].options.includes('orders o ON o.user_id = u.id'));
  assert.equal(view.payload.clauses[0].answer, 'u.name');
  assert.equal(view.payload.clauses[1].answer, 'users u');
  assert.equal(view.payload.clauses[2].answer, 'orders o ON o.user_id = u.id');
  assert.ok(view.payload.clauses[0].keywordOptions.includes('SELECT'));
  assert.ok(view.payload.clauses[1].keywordOptions.includes('FROM'));
  assert.ok(view.payload.clauses[2].keywordOptions.includes('JOIN'));
});

test('seeds and records activity items', async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'braniac-activities-'));
  const file = path.join(home, 'learning.json');
  const store = new LearningStore(file, () => undefined);
  try {
    const items = await store.seedItems(activityItemsFor(tour()));
    assert.equal(items.length, 4);

    const updated = await store.record(items[0].id, 'my order', 'shaky');
    assert.equal(updated.attempts, 1);
    assert.equal(updated.lastRating, 'shaky');

    const saved = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.equal(saved.items[items[0].id].kind, 'activity');
  } finally {
    store.dispose();
    await fs.rm(home, { recursive: true, force: true });
  }
});
