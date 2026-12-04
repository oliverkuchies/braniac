const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  normalizeLearning,
  recallFeedbackFrom,
  recallItemsFor,
} = require('../out/shared/recall.js');
const { LearningStore } = require('../out/shared/learningStore.js');

function tour(overrides = {}) {
  return {
    id: 'tour-1',
    sessionId: 'session-1',
    title: 'Retry logic',
    createdAt: 1,
    steps: [
      {
        file: '/repo/retry.ts',
        line: 3,
        endLine: 5,
        code: 'for (;;) {}',
        what: 'Loops.',
      },
    ],
    recall: [
      {
        question: 'What happens after the third failure?',
        answer: 'It gives up and throws the last error.',
        hint: 'Look at the attempt counter.',
        concept: 'retry budget',
        step: 0,
      },
    ],
    ...overrides,
  };
}

test('builds recall items with the step context and a due date', () => {
  const now = 1_000_000;
  const items = recallItemsFor(tour(), now);

  assert.equal(items.length, 1);
  assert.equal(items[0].id, 'session-1:tour-1:0');
  assert.equal(items[0].file, '/repo/retry.ts');
  assert.equal(items[0].line, 3);
  assert.equal(items[0].code, 'for (;;) {}');
  assert.equal(items[0].attempts, 0);
});

test('uses the saved source block for recall, not the first-line anchor', () => {
  const withSource = tour({
    steps: [
      {
        file: '/repo/retry.ts',
        line: 3,
        endLine: 5,
        code: 'for (;;) {',
        source: 'for (;;) {\n  retry();\n}',
        what: 'Loops.',
      },
    ],
  });

  const items = recallItemsFor(withSource);
  assert.equal(items[0].code, 'for (;;) {\n  retry();\n}');
});

test('normalises quiz feedback and drops malformed entries', () => {
  const items = recallFeedbackFrom([
    { question: 'Why a Set?', answer: 'Faster lookup', model: 'O(1) per lookup', rating: 'shaky', concept: 'Set' },
    { question: '', answer: 'Blank', model: 'Model', rating: 'got-it' },
    { question: 'No model?', answer: 'Answer', rating: 'got-it' },
    { question: 'Bad rating?', answer: 'Answer', model: 'Model', rating: 'perfect' },
  ]);

  assert.equal(items.length, 1);
  assert.deepEqual(items[0], {
    question: 'Why a Set?',
    answer: 'Faster lookup',
    model: 'O(1) per lookup',
    rating: 'shaky',
    concept: 'Set',
  });
});

test('ignores recall entries without a question or answer', () => {
  const items = recallItemsFor(
    tour({
      recall: [
        { question: '', answer: 'Answer.' },
        { question: 'Question?', answer: '' },
        { question: 'Kept?', answer: 'Yes.' },
      ],
    }),
  );

  assert.equal(items.length, 1);
  assert.equal(items[0].question, 'Kept?');
});

test('normalises a learning file and drops malformed items', () => {
  const learning = normalizeLearning({
    version: 1,
    items: {
      good: {
        sessionId: 's',
        tourId: 't',
        question: 'Q?',
        answer: 'A.',
        attempts: 2,
        lastRating: 'shaky',
      },
      missingAnswer: { sessionId: 's', tourId: 't', question: 'Q?' },
      missingTour: { sessionId: 's', question: 'Q?', answer: 'A.' },
    },
  });

  assert.deepEqual(Object.keys(learning.items), ['good']);
  assert.equal(learning.items.good.attempts, 2);
  assert.equal(learning.items.good.lastRating, 'shaky');
});

test('seeds only the number of questions the quiz asks for', async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'braniac-learning-'));
  const file = path.join(home, 'learning.json');
  const store = new LearningStore(file, () => undefined);
  const five = tour({
    recall: Array.from({ length: 5 }, (_, index) => ({
      question: `Question ${index}?`,
      answer: `Answer ${index}.`,
    })),
  });
  try {
    const items = await store.seedTour(five, Date.now(), 3);
    assert.equal(items.length, 3);
    const saved = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.equal(Object.keys(saved.items).length, 3);
  } finally {
    store.dispose();
    await fs.rm(home, { recursive: true, force: true });
  }
});

test('seeds a tour once and records a rating', async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'braniac-learning-'));
  const file = path.join(home, 'learning.json');
  let changes = 0;
  const store = new LearningStore(file, () => {
    changes += 1;
  });
  try {
    const items = await store.seedTour(tour());
    assert.equal(items.length, 1);

    const updated = await store.record(items[0].id, 'My answer', 'missed');
    assert.equal(updated.attempts, 1);
    assert.equal(updated.lastAnswer, 'My answer');
    assert.equal(updated.lastRating, 'missed');

    const seededAgain = await store.seedTour(tour());
    assert.equal(seededAgain[0].attempts, 1);
    assert.equal(seededAgain[0].lastRating, 'missed');
    assert.ok(changes >= 1);

    const saved = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.equal(saved.version, 1);
    assert.equal(saved.items[items[0].id].lastRating, 'missed');
  } finally {
    store.dispose();
    await fs.rm(home, { recursive: true, force: true });
  }
});

test('normalises step checks and keeps them separate from recall items', () => {
  const learning = normalizeLearning({
    version: 1,
    items: {},
    checks: {
      'session:tour:1': {
        sessionId: 'session',
        tourId: 'tour',
        step: 1,
        state: 'got-it',
        at: 10,
      },
      bad: { sessionId: 'session', tourId: 'tour', step: 2, state: 'maybe' },
    },
  });

  assert.deepEqual(Object.keys(learning.checks), ['session:tour:1']);
  assert.equal(learning.checks['session:tour:1'].state, 'got-it');
});

test('stores a step check and reads it back for the tour', async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'braniac-checks-'));
  const file = path.join(home, 'learning.json');
  const store = new LearningStore(file, () => undefined);
  try {
    await store.setStepCheck('session-1', 'tour-1', 2, 'shaky');
    assert.equal(store.stepCheck('session-1', 'tour-1', 2), 'shaky');
    assert.equal(store.stepCheck('session-1', 'tour-1', 1), undefined);
    assert.deepEqual([...store.checksForTour('session-1', 'tour-1')], [[2, 'shaky']]);

    const saved = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.equal(saved.checks['session-1:tour-1:2'].state, 'shaky');
  } finally {
    store.dispose();
    await fs.rm(home, { recursive: true, force: true });
  }
});
