const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  normalizeLearning,
  recallFeedbackFrom,
  recallItemsFor,
  recallView,
} = require('../out/shared/recall.js');
const { LearningStore } = require('../out/shared/learningStore.js');
const { pointsService } = require('../out/shared/pointsService.js');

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

test('exposes the source step so the quiz can link back to it', () => {
  const items = recallItemsFor(tour());
  const view = recallView(items[0]);

  assert.equal(view.step, 0);
  assert.equal(view.where, 'retry.ts · lines 3–5');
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
    assert.equal(saved.version, 2);
    assert.equal(saved.items[items[0].id].lastRating, 'missed');
    assert.equal(saved.rewards[`answer:${items[0].id}`].value, 0);
  } finally {
    store.dispose();
    await fs.rm(home, { recursive: true, force: true });
  }
});

test('normalises reward events and drops malformed ones', () => {
  const learning = normalizeLearning({
    version: 2,
    items: {},
    checks: {},
    rewards: {
      good: { kind: 'answer', value: 3, at: 5, sessionId: 's', tourId: 't', itemId: 'i' },
      badKind: { kind: 'nope', value: 1, at: 5, sessionId: 's', tourId: 't' },
      badValue: { kind: 'answer', value: '3', at: 5, sessionId: 's', tourId: 't' },
      badTour: { kind: 'answer', value: 3, at: 5, sessionId: 's' },
    },
  });

  assert.deepEqual(Object.keys(learning.rewards), ['good']);
  assert.equal(learning.rewards.good.value, 3);
  assert.equal(learning.rewards.good.kind, 'answer');
  assert.equal(learning.version, 2);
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

function twoItemTour() {
  return tour({
    recall: [
      { question: 'First question?', answer: 'First answer.', step: 0 },
      { question: 'Second question?', answer: 'Second answer.', step: 0 },
    ],
  });
}

async function withStore(run) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'braniac-rewards-'));
  const store = new LearningStore(path.join(home, 'learning.json'), () => undefined);
  try {
    return await run(store);
  } finally {
    store.dispose();
    await fs.rm(home, { recursive: true, force: true });
  }
}

test('rewards a correct answer once and grants First Light', async () => {
  await withStore(async (store) => {
    const items = await store.seedItems(recallItemsFor(twoItemTour()));
    await store.record(items[0].id, 'First answer.', 'got-it');

    let reward = store.quizReward('session-1', 'tour-1');
    assert.equal(reward.total, 3);
    assert.equal(reward.earned, 3);
    assert.equal(reward.answered, 1);
    assert.deepEqual(reward.badges, ['first-light']);
    assert.equal(reward.completed, false);

    await store.record(items[0].id, 'First answer.', 'got-it');
    reward = store.quizReward('session-1', 'tour-1');
    assert.equal(reward.total, 3);
    assert.equal(reward.earned, 3);
  });
});

test('floors a negative reward at zero and recovers it later', async () => {
  await withStore(async (store) => {
    const items = await store.seedItems(recallItemsFor(tour()));

    await store.record(items[0].id, 'Wrong.', 'missed');
    let reward = store.quizReward('session-1', 'tour-1');
    assert.equal(reward.total, 0);
    assert.equal(reward.earned, 0);

    await store.record(items[0].id, 'Right.', 'got-it');
    reward = store.quizReward('session-1', 'tour-1');
    assert.equal(reward.total, 3);
    assert.equal(reward.earned, 3);
    assert.ok(reward.badges.includes('recovery'));
    assert.ok(reward.badges.includes('first-light'));
  });
});

test('keeps the why line on a seeded question', async () => {
  await withStore(async (store) => {
    const withWhy = tour({
      recall: [{ question: 'Why retry?', answer: 'Transient errors.', why: 'You said you want to get fluent in resilience.', step: 0 }],
    });
    const [item] = await store.seedItems(recallItemsFor(withWhy), 500);
    assert.equal(item.why, 'You said you want to get fluent in resilience.');
  });
});

test('does not grant Recovery for a retry inside the same quiz', async () => {
  await withStore(async (store) => {
    const [item] = await store.seedItems(recallItemsFor(tour()));
    await store.markAttempted(item.id, 1000);
    await store.record(item.id, 'Right.', 'shaky', 2000);

    assert.ok(!store.points().badges.includes('recovery'));
  });
});

test('completes a quiz when every item is attempted and only awards once', async () => {
  await withStore(async (store) => {
    const items = await store.seedItems(recallItemsFor(twoItemTour()));
    assert.equal(await store.completeQuiz('session-1', 'tour-1'), false);

    await store.record(items[0].id, 'First answer.', 'got-it');
    assert.equal(await store.completeQuiz('session-1', 'tour-1'), false);

    await store.record(items[1].id, 'Second answer.', 'got-it');
    assert.equal(await store.completeQuiz('session-1', 'tour-1'), true);

    const reward = store.quizReward('session-1', 'tour-1');
    assert.equal(reward.completed, true);
    assert.equal(reward.quizzes, 1);
    assert.equal(reward.total, 3 + 3 + 2 + 3);
    assert.ok(reward.badges.includes('clean-sweep'));

    assert.equal(await store.completeQuiz('session-1', 'tour-1'), false);
    assert.equal(store.quizReward('session-1', 'tour-1').quizzes, 1);
  });
});

test('records a skipped quiz and refunds it when the quiz is completed', async () => {
  await withStore(async (store) => {
    const items = await store.seedItems(recallItemsFor(twoItemTour()));
    assert.equal(await store.skipQuiz('session-1', 'tour-1', 0), true);
    assert.equal(await store.skipQuiz('session-1', 'tour-1', 0), false);

    let reward = store.quizReward('session-1', 'tour-1');
    assert.equal(reward.skipped, true);
    assert.equal(reward.total, 0);
    assert.equal(reward.earned, 0);

    await store.record(items[0].id, 'First answer.', 'got-it');
    await store.record(items[1].id, 'Second answer.', 'shaky');
    await store.completeQuiz('session-1', 'tour-1');

    reward = store.quizReward('session-1', 'tour-1');
    assert.equal(reward.skipped, false);
    assert.equal(reward.completed, true);
    assert.equal(reward.total, 3 + 1 + 2);
  });
});

test('does not penalise a skip after the quiz was already completed', async () => {
  await withStore(async (store) => {
    const items = await store.seedItems(recallItemsFor(twoItemTour()));
    await store.record(items[0].id, 'First answer.', 'got-it');
    await store.record(items[1].id, 'Second answer.', 'got-it');
    await store.completeQuiz('session-1', 'tour-1');

    assert.equal(await store.skipQuiz('session-1', 'tour-1', 0), false);
    assert.equal(store.quizReward('session-1', 'tour-1').total, 3 + 3 + 2 + 3);
  });
});

test('summarises all-time points, quizzes, badges and the last week', () => {
  const now = 1_000_000_000_000;
  const day = 24 * 60 * 60 * 1000;
  const points = pointsService.summary(
    [
      { id: 'a', kind: 'answer', value: 3, at: now - 8 * day, sessionId: 's', tourId: 't', itemId: 'i' },
      { id: 'b', kind: 'answer', value: 1, at: now - day, sessionId: 's', tourId: 't', itemId: 'j' },
      { id: 'c', kind: 'quiz-complete', value: 2, at: now - day, sessionId: 's', tourId: 't' },
      { id: 'd', kind: 'badge', value: 0, at: now - day, sessionId: 's', tourId: 't', badge: 'first-light' },
    ],
    now,
  );

  assert.equal(points.total, 6);
  assert.equal(points.week, 3);
  assert.equal(points.quizzes, 1);
  assert.deepEqual(points.badges, ['first-light']);
  assert.equal(
    pointsService.summary(
      [{ id: 'x', kind: 'skip', value: -5, at: now, sessionId: 's', tourId: 't' }],
      now,
    ).total,
    0,
  );
});

test('reads all-time points from the store after a quiz', async () => {
  await withStore(async (store) => {
    const items = await store.seedItems(recallItemsFor(twoItemTour()));
    assert.equal(store.points().total, 0);

    await store.record(items[0].id, 'First answer.', 'got-it');
    await store.record(items[1].id, 'Second answer.', 'got-it');
    await store.completeQuiz('session-1', 'tour-1');

    const points = store.points();
    assert.equal(points.total, 3 + 3 + 2 + 3);
    assert.equal(points.quizzes, 1);
    assert.deepEqual(points.badges, ['first-light', 'clean-sweep']);
  });
});

test('records the section topic on recall items for topic strengths', () => {
  const tagged = tour({
    sections: [
      { title: 'API', kind: 'api' },
      { title: 'Retry logic', kind: 'logic' },
    ],
    steps: [{ file: '/repo/retry.ts', line: 3, section: 1, what: 'Loops.' }],
  });

  const items = recallItemsFor(tagged);
  assert.equal(items[0].sectionKind, 'logic');
});

test('keeps a known section topic when loading and drops an unknown one', () => {
  const normalized = normalizeLearning({
    items: {
      a: { sessionId: 's', tourId: 't', question: 'q', answer: 'a', sectionKind: 'api' },
      b: { sessionId: 's', tourId: 't', question: 'q', answer: 'a', sectionKind: 'nonsense' },
    },
  });

  assert.equal(normalized.items.a.sectionKind, 'api');
  assert.equal(normalized.items.b.sectionKind, undefined);
});
