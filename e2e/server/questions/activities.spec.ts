import { demoTour, expect, PROFILE, test } from '../../support/serverHarness';

const ACTIVITY_ITEM_DATA_KIND_ORDER_FLOW = '.activity-item[data-kind="order-flow"]';
const ORDER_ITEM = '.order-item';
const DATA_ACTIVITY_CHECK = '[data-activity-check]';
const PUT_THE_RETRY_FLOW_BACK_IN_ORDER = 'Put the retry flow back in order.';
const RETRY_FLOW = 'retry flow';
const RETRY_BUDGET = 'retry budget';
const ATTEMPTS_MAXATTEMPTS = 'attempts >= maxAttempts';
const WHAT_BREAKS = 'what-breaks';
const WITHOUT_THE_GUARD_THE_LOOP_RETRIES_FOREVER = 'Without the guard the loop retries forever.';
const IT_RETRIES_FOREVER = 'It retries forever.';
const SESSION_DEMO = 'session-demo';
const NAV_BUTTON_PRIMARY = '.nav button.primary';
const ACTIVITY_ITEM = '.activity-item';
const RECALL_ITEM = '.recall-item';
const ACTIVITY_ITEM_DATA_KIND_CLOZE = '.activity-item[data-kind="cloze"]';
const ACTIVITY_STATUS = '.activity-status';
const ACTIVITY_EXPLAIN = '.activity-explain';
const LEARNING_JSON = 'learning.json';
const ACTIVITY_INPUT = '.activity-input';
const SESSIONS_SESSION_DEMO_QUESTION_JSON = 'sessions/session-demo/question.json';
const SESSIONS_SESSION_DEMO_ANSWER_JSON = 'sessions/session-demo/answer.json';
const DATA_RATED = 'data-rated';
const ACTIVITY_ITEM_DATA_KIND_WHAT_BREAKS = '.activity-item[data-kind="what-breaks"]';
const DATA_ACTIVITY_CHECK_AI = '[data-activity-check-ai]';
const ACTIVITY_FEEDBACK = '.activity-feedback';

function parseAnswer(raw: string | null): string[] {
  if (raw === null) {
    return [];
  }
  return raw.split(',');
}

function activityRating(value: { items?: Record<string, { lastRating?: string }> }, key: string): string | undefined {
  return value?.items?.[key]?.lastRating;
}

async function solveOrder(frame: import('playwright/test').Page) {
  const flow = frame.locator(ACTIVITY_ITEM_DATA_KIND_ORDER_FLOW);
  const rawAnswer = await flow.getAttribute('data-answer');
  const answer = parseAnswer(rawAnswer);
  for (let target = 0; target < answer.length; target++) {
    for (;;) {
      const ids = await flow
        .locator(ORDER_ITEM)
        .evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.nodeId));
      const index = ids.indexOf(answer[target]);
      if (index === target) {
        break;
      }
      await flow.locator(ORDER_ITEM).nth(index).locator('[data-order-up]').click();
    }
  }
  await flow.locator(DATA_ACTIVITY_CHECK).click();
  return flow;
}

function activities() {
  return [
    {
      id: 'flow',
      kind: 'order-flow',
      prompt: PUT_THE_RETRY_FLOW_BACK_IN_ORDER,
      explain: 'The guard runs before the write, so validate first.',
      concept: RETRY_FLOW,
      step: 0,
      payload: {
        nodes: [
          { id: 'a', label: 'validate' },
          { id: 'b', label: 'retry' },
          { id: 'c', label: 'throw' },
        ],
        edges: [
          ['a', 'b'],
          ['b', 'c'],
        ],
        answer: ['a', 'b', 'c'],
      },
    },
    {
      id: 'gap',
      kind: 'cloze',
      prompt: 'Fill the guard.',
      explain: 'The guard stops the retry once the budget is spent.',
      concept: RETRY_BUDGET,
      step: 0,
      payload: {
        code: 'if (___) {\n  return responses;\n}',
        answer: ATTEMPTS_MAXATTEMPTS,
      },
    },
    {
      id: 'break',
      kind: WHAT_BREAKS,
      prompt: 'What breaks if the guard goes?',
      explain: WITHOUT_THE_GUARD_THE_LOOP_RETRIES_FOREVER,
      concept: 'termination',
      step: 0,
      payload: {
        code: 'for (let attempt = 0; attempt < maxAttempts; attempt += 1) {}',
        change: 'Removed the attempt limit from the loop.',
        answer: IT_RETRIES_FOREVER,
      },
    },
    {
      id: 'cost',
      kind: 'cost-check',
      prompt: 'Name the cost.',
      explain: 'One pass over the responses, O(1) extra space.',
      concept: 'linear scan',
      step: 0,
      payload: {
        code: 'for (const response of responses) {}',
        answer: { time: 'O(n)', space: 'O(1)' },
      },
    },
  ];
}

test('runs an order puzzle and a fill-the-gap, then rates the recall question', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO, {
    activities: activities(),
    recall: [
      {
        question: 'What happens after the third failed attempt?',
        answer: 'The policy gives up and the last error is thrown.',
        concept: RETRY_BUDGET,
        step: 0,
      },
      {
        question: 'Why is the delay exponential?',
        answer: 'It gives the downstream service more room to recover.',
        concept: 'exponential backoff',
        step: 1,
      },
      {
        question: 'What breaks if the final throw is removed?',
        answer: 'The caller cannot tell that retries were exhausted.',
        concept: 'error propagation',
        step: 2,
      },
    ],
  });
  const frame = await session.startTour(SESSION_DEMO, tour);

  const finish = frame.locator(NAV_BUTTON_PRIMARY);
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }

  await expect(frame.locator('.recall')).toBeVisible();
  await expect(frame.locator('.recall h2')).toHaveText('Lock in what you read');
  await expect(frame.locator(ACTIVITY_ITEM)).toHaveCount(2);
  await expect(frame.locator(RECALL_ITEM)).toHaveCount(1);
  await expect(frame.locator(ACTIVITY_ITEM_DATA_KIND_ORDER_FLOW)).toBeVisible();
  await expect(frame.locator(ACTIVITY_ITEM_DATA_KIND_CLOZE)).toBeVisible();

  const flow = await solveOrder(frame);
  await expect(flow.locator(ACTIVITY_STATUS)).toContainText('Locked in');
  await expect(flow.locator(ACTIVITY_EXPLAIN)).toBeVisible();
  await expect(flow.locator(ORDER_ITEM)).toHaveCount(3);
  await files.waitForJson(
    LEARNING_JSON,
    (value) => value.items?.[`session-demo:${tour.id}:activity:flow`]?.lastRating === 'got-it',
  );

  const cloze = frame.locator(ACTIVITY_ITEM_DATA_KIND_CLOZE);
  await cloze.locator(ACTIVITY_INPUT).fill(ATTEMPTS_MAXATTEMPTS);
  await expect(cloze.locator(ACTIVITY_INPUT)).toHaveValue(ATTEMPTS_MAXATTEMPTS);
  await cloze.locator(DATA_ACTIVITY_CHECK).click();
  await expect(cloze.locator('.cloze-blank')).toHaveText(ATTEMPTS_MAXATTEMPTS);
  await expect(cloze.locator(ACTIVITY_STATUS)).toContainText('Locked in');
  await expect(cloze.locator(ACTIVITY_EXPLAIN)).toBeVisible();

  const recall = frame.locator(RECALL_ITEM);
  const answer = 'The policy gives up and throws the last error.';
  await recall.locator('.recall-answer').fill(answer);
  await recall.locator('[data-recall-check-ai]').click();
  const checked = await files.waitForJson(
    SESSIONS_SESSION_DEMO_QUESTION_JSON,
    (value) => value.activity?.kind === 'recall' && value.activity?.response === answer,
  );
  files.json(SESSIONS_SESSION_DEMO_ANSWER_JSON, {
    id: 'answer-recall',
    text: 'Correct: the retry budget ends there.',
    activity: { id: checked.activity.id, verdict: 'correct' },
    at: Date.now(),
  });
  await expect(recall).toHaveAttribute(DATA_RATED, 'true');
  await expect(frame.locator('.recall-summary')).toContainText('All 3 locked in');
  await expect(frame.locator('[data-action="showQuizResult"]')).toHaveText('Complete Tour');

  const learning = await files.waitForJson(
    LEARNING_JSON,
    (value) =>
      activityRating(value, `session-demo:${tour.id}:activity:flow`) === 'got-it' &&
      activityRating(value, `session-demo:${tour.id}:activity:gap`) === 'got-it',
  );
  expect(learning.items[`session-demo:${tour.id}:activity:flow`]).toMatchObject({
    kind: 'activity',
    question: PUT_THE_RETRY_FLOW_BACK_IN_ORDER,
    concept: RETRY_FLOW,
    lastRating: 'got-it',
    attempts: 1,
  });
});

test('checks a free-text answer with Braniac and allows a retry', async ({ files, launch }) => {
  files.writeProfile({ ...PROFILE, quiz: { enabled: true, questions: 5 } });
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO, {
    activities: activities(),
    recall: Array.from({ length: 5 }, (_, index) => ({
      question: `Recall question ${index + 1}?`,
      answer: `Recall answer ${index + 1}.`,
      step: 0,
    })),
  });
  const frame = await session.startTour(SESSION_DEMO, tour);

  const finish = frame.locator(NAV_BUTTON_PRIMARY);
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }

  await expect(frame.locator(ACTIVITY_ITEM)).toHaveCount(4);
  const broken = frame.locator(ACTIVITY_ITEM_DATA_KIND_WHAT_BREAKS);
  await broken.locator(ACTIVITY_INPUT).fill(IT_RETRIES_FOREVER);
  await broken.locator(DATA_ACTIVITY_CHECK_AI).click();
  await expect(broken.locator(ACTIVITY_FEEDBACK)).toContainText('Reading your answer');

  const first = await files.waitForJson(
    SESSIONS_SESSION_DEMO_QUESTION_JSON,
    (value) => value.activity?.response === IT_RETRIES_FOREVER,
  );
  expect(first.activity).toMatchObject({
    kind: WHAT_BREAKS,
    model: IT_RETRIES_FOREVER,
    why: WITHOUT_THE_GUARD_THE_LOOP_RETRIES_FOREVER,
    attempt: 1,
  });

  files.json(SESSIONS_SESSION_DEMO_ANSWER_JSON, {
    id: 'answer-retry',
    text: 'You have the loop, but name where the guard sat.',
    activity: { id: first.activity.id, verdict: 'retry' },
    at: Date.now(),
  });

  await expect(broken.locator(ACTIVITY_FEEDBACK)).toContainText('name where the guard sat');
  await expect(broken.locator(DATA_ACTIVITY_CHECK_AI)).toHaveText('Check again');
  await expect(broken.locator('[data-activity-explain]')).toBeHidden();
  await expect(broken.locator(ACTIVITY_INPUT)).toBeEnabled();

  await broken
    .locator(ACTIVITY_INPUT)
    .fill('Without the guard, the loop never hits maxAttempts, so it retries forever.');
  await broken.locator(DATA_ACTIVITY_CHECK_AI).click();
  const second = await files.waitForJson(SESSIONS_SESSION_DEMO_QUESTION_JSON, (value) => value.activity?.attempt === 2);
  expect(second.activity.response).toContain('never hits maxAttempts');

  files.json(SESSIONS_SESSION_DEMO_ANSWER_JSON, {
    id: 'answer-correct',
    text: 'That is it: the guard is what ends the loop.',
    activity: { id: second.activity.id, verdict: 'correct' },
    at: Date.now(),
  });

  await expect(broken).toHaveAttribute(DATA_RATED, 'true');
  await expect(broken.locator(ACTIVITY_FEEDBACK)).toContainText('the guard is what ends the loop');
  await expect(broken.locator(ACTIVITY_EXPLAIN)).toBeVisible();
  await expect(broken.locator(ACTIVITY_INPUT)).toBeDisabled();

  const learning = await files.waitForJson(
    LEARNING_JSON,
    (value) => value.items?.[`session-demo:${tour.id}:activity:break`]?.lastRating === 'shaky',
  );
  expect(learning.items[`session-demo:${tour.id}:activity:break`].attempts).toBe(1);
});

test('keeps a puzzle open after a wrong retry instead of closing it as missed', async ({ files, launch }) => {
  files.writeProfile({ ...PROFILE, quiz: { enabled: true, questions: 5 } });
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO, {
    activities: activities(),
    recall: Array.from({ length: 5 }, (_, index) => ({
      question: `Recall question ${index + 1}?`,
      answer: `Recall answer ${index + 1}.`,
      step: 0,
    })),
  });
  const frame = await session.startTour(SESSION_DEMO, tour);

  const finish = frame.locator(NAV_BUTTON_PRIMARY);
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }

  const cloze = frame.locator(ACTIVITY_ITEM_DATA_KIND_CLOZE);
  const input = cloze.locator(ACTIVITY_INPUT);

  await input.fill('wrong');
  await cloze.locator(DATA_ACTIVITY_CHECK).click();
  await expect(cloze.locator(ACTIVITY_STATUS)).toContainText('Try once more');
  await expect(cloze).toHaveAttribute(DATA_RATED, 'false');
  await expect(input).toBeEnabled();

  await input.fill('still wrong');
  await cloze.locator(DATA_ACTIVITY_CHECK).click();
  await expect(cloze.locator(ACTIVITY_STATUS)).toContainText('The answer is attempts >= maxAttempts. Try it.');
  await expect(cloze).toHaveAttribute(DATA_RATED, 'false');
  await expect(input).toBeEnabled();

  await input.fill(ATTEMPTS_MAXATTEMPTS);
  await cloze.locator(DATA_ACTIVITY_CHECK).click();
  await expect(cloze).toHaveAttribute(DATA_RATED, 'true');
  await expect(cloze.locator(ACTIVITY_STATUS)).toContainText('Nearly there');

  const learning = await files.waitForJson(
    LEARNING_JSON,
    (value) => value.items?.[`session-demo:${tour.id}:activity:gap`]?.lastRating === 'shaky',
  );
  expect(learning.items[`session-demo:${tour.id}:activity:gap`].attempts).toBe(1);
});

test('keeps a free-text draft across a re-render', async ({ files, launch }) => {
  files.writeProfile({ ...PROFILE, quiz: { enabled: true, questions: 5 } });
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO, {
    activities: activities(),
    recall: Array.from({ length: 5 }, (_, index) => ({
      question: `Recall question ${index + 1}?`,
      answer: `Recall answer ${index + 1}.`,
      step: 0,
    })),
  });
  const frame = await session.startTour(SESSION_DEMO, tour);

  const finish = frame.locator(NAV_BUTTON_PRIMARY);
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }

  await expect(frame.locator(ACTIVITY_ITEM)).toHaveCount(4);
  const broken = frame.locator(ACTIVITY_ITEM_DATA_KIND_WHAT_BREAKS);
  const draft = 'It retries forever and the queue backs up.';
  await broken.locator(ACTIVITY_INPUT).fill(draft);

  await solveOrder(frame);
  await expect(frame.locator('.activity-item[data-kind="order-flow"] .activity-status')).toContainText('Locked in');
  await expect(broken.locator(ACTIVITY_INPUT)).toHaveValue(draft);

  await broken.locator(DATA_ACTIVITY_CHECK_AI).click();
  const check = await files.waitForJson(
    SESSIONS_SESSION_DEMO_QUESTION_JSON,
    (value) => value.activity?.response === draft,
  );
  files.json(SESSIONS_SESSION_DEMO_ANSWER_JSON, {
    id: 'answer-draft',
    text: 'Correct: the draft survived.',
    activity: { id: check.activity.id, verdict: 'correct' },
    at: Date.now(),
  });
  await expect(broken.locator(ACTIVITY_FEEDBACK)).toContainText('the draft survived');
  await expect(broken).toHaveAttribute(DATA_RATED, 'true');

  const learning = await files.waitForJson(
    LEARNING_JSON,
    (value) => value.items?.[`session-demo:${tour.id}:activity:break`]?.lastRating === 'got-it',
  );
  expect(learning.items[`session-demo:${tour.id}:activity:break`]).toMatchObject({
    lastRating: 'got-it',
    lastAnswer: draft,
  });
});
