import { PROFILE, demoTour, expect, test } from '../support/harness';

async function solveOrder(frame: import('playwright/test').Frame) {
  const flow = frame.locator('.activity-item[data-kind="order-flow"]');
  const answer = (await flow.getAttribute('data-answer'))?.split(',') ?? [];
  for (let target = 0; target < answer.length; target++) {
    for (;;) {
      const ids = await flow.locator('.order-item').evaluateAll((items) =>
        items.map((item) => (item as HTMLElement).dataset.nodeId),
      );
      const index = ids.indexOf(answer[target]);
      if (index === target) {
        break;
      }
      await flow.locator('.order-item').nth(index).locator('[data-order-up]').click();
    }
  }
  await flow.locator('[data-activity-check]').click();
  return flow;
}

function activities() {
  return [
    {
      id: 'flow',
      kind: 'order-flow',
      prompt: 'Put the retry flow back in order.',
      explain: 'The guard runs before the write, so validate first.',
      concept: 'retry flow',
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
      concept: 'retry budget',
      step: 0,
      payload: {
        code: 'if (___) {\n  return responses;\n}',
        answer: 'attempts >= maxAttempts',
      },
    },
    {
      id: 'break',
      kind: 'what-breaks',
      prompt: 'What breaks if the guard goes?',
      explain: 'Without the guard the loop retries forever.',
      concept: 'termination',
      step: 0,
      payload: {
        code: 'for (let attempt = 0; attempt < maxAttempts; attempt += 1) {}',
        change: 'Removed the attempt limit from the loop.',
        answer: 'It retries forever.',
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
  const tour = demoTour(files.paths.workspace, 'session-demo', {
    activities: activities(),
    recall: [
      {
        question: 'What happens after the third failed attempt?',
        answer: 'The policy gives up and the last error is thrown.',
        concept: 'retry budget',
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
  const frame = await session.startTour('session-demo', tour);

  const finish = frame.locator('.nav button.primary');
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }

  await expect(frame.locator('.recall')).toBeVisible();
  await expect(frame.locator('.recall h2')).toHaveText('Lock in what you read');
  await expect(frame.locator('.activity-item')).toHaveCount(2);
  await expect(frame.locator('.recall-item')).toHaveCount(1);
  await expect(frame.locator('.activity-item[data-kind="order-flow"]')).toBeVisible();
  await expect(frame.locator('.activity-item[data-kind="cloze"]')).toBeVisible();

  const flow = await solveOrder(frame);
  await expect(flow.locator('.activity-status')).toContainText('Locked in');
  await expect(flow.locator('.activity-explain')).toBeVisible();
  await expect(flow.locator('.order-item')).toHaveCount(3);
  await files.waitForJson(
    'learning.json',
    (value) => value.items?.[`session-demo:${tour.id}:activity:flow`]?.lastRating === 'got-it',
  );

  const cloze = frame.locator('.activity-item[data-kind="cloze"]');
  await cloze.locator('.activity-input').fill('attempts >= maxAttempts');
  await expect(cloze.locator('.activity-input')).toHaveValue('attempts >= maxAttempts');
  await cloze.locator('[data-activity-check]').click();
  await expect(cloze.locator('.cloze-blank')).toHaveText('attempts >= maxAttempts');
  await expect(cloze.locator('.activity-status')).toContainText('Locked in');
  await expect(cloze.locator('.activity-explain')).toBeVisible();

  const recall = frame.locator('.recall-item');
  const answer = 'The policy gives up and throws the last error.';
  await recall.locator('.recall-answer').fill(answer);
  await recall.locator('[data-recall-check-ai]').click();
  const checked = await files.waitForJson(
    'sessions/session-demo/question.json',
    (value) => value.activity?.kind === 'recall' && value.activity?.response === answer,
  );
  files.json('sessions/session-demo/answer.json', {
    id: 'answer-recall',
    text: 'Correct: the retry budget ends there.',
    activity: { id: checked.activity.id, verdict: 'correct' },
    at: Date.now(),
  });
  await expect(recall).toHaveAttribute('data-rated', 'true');
  await expect(frame.locator('.recall-summary')).toContainText('All 3 locked in');
  await expect(frame.locator('[data-action="showQuizResult"]')).toHaveText('Complete Tour');

  const learning = await files.waitForJson(
    'learning.json',
    (value) =>
      value.items?.[`session-demo:${tour.id}:activity:flow`]?.lastRating === 'got-it' &&
      value.items?.[`session-demo:${tour.id}:activity:gap`]?.lastRating === 'got-it',
  );
  expect(learning.items[`session-demo:${tour.id}:activity:flow`]).toMatchObject({
    kind: 'activity',
    question: 'Put the retry flow back in order.',
    concept: 'retry flow',
    lastRating: 'got-it',
    attempts: 1,
  });
});

test('checks a free-text answer with Braniac and allows a retry', async ({ files, launch }) => {
  files.writeProfile({ ...PROFILE, quiz: { enabled: true, questions: 5 } });
  const session = await launch();
  const tour = demoTour(files.paths.workspace, 'session-demo', {
    activities: activities(),
    recall: Array.from({ length: 5 }, (_, index) => ({
      question: `Recall question ${index + 1}?`,
      answer: `Recall answer ${index + 1}.`,
      step: 0,
    })),
  });
  const frame = await session.startTour('session-demo', tour);

  const finish = frame.locator('.nav button.primary');
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }

  await expect(frame.locator('.activity-item')).toHaveCount(4);
  const broken = frame.locator('.activity-item[data-kind="what-breaks"]');
  await broken.locator('.activity-input').fill('It retries forever.');
  await broken.locator('[data-activity-check-ai]').click();
  await expect(broken.locator('.activity-feedback')).toContainText('Reading your answer');

  const first = await files.waitForJson(
    'sessions/session-demo/question.json',
    (value) => value.activity?.response === 'It retries forever.',
  );
  expect(first.activity).toMatchObject({
    kind: 'what-breaks',
    model: 'It retries forever.',
    why: 'Without the guard the loop retries forever.',
    attempt: 1,
  });

  files.json('sessions/session-demo/answer.json', {
    id: 'answer-retry',
    text: 'You have the loop, but name where the guard sat.',
    activity: { id: first.activity.id, verdict: 'retry' },
    at: Date.now(),
  });

  await expect(broken.locator('.activity-feedback')).toContainText('name where the guard sat');
  await expect(broken.locator('[data-activity-check-ai]')).toHaveText('Check again');
  await expect(broken.locator('[data-activity-explain]')).toBeHidden();
  await expect(broken.locator('.activity-input')).toBeEnabled();

  await broken.locator('.activity-input').fill('Without the guard, the loop never hits maxAttempts, so it retries forever.');
  await broken.locator('[data-activity-check-ai]').click();
  const second = await files.waitForJson(
    'sessions/session-demo/question.json',
    (value) => value.activity?.attempt === 2,
  );
  expect(second.activity.response).toContain('never hits maxAttempts');

  files.json('sessions/session-demo/answer.json', {
    id: 'answer-correct',
    text: 'That is it: the guard is what ends the loop.',
    activity: { id: second.activity.id, verdict: 'correct' },
    at: Date.now(),
  });

  await expect(broken).toHaveAttribute('data-rated', 'true');
  await expect(broken.locator('.activity-feedback')).toContainText('the guard is what ends the loop');
  await expect(broken.locator('.activity-explain')).toBeVisible();
  await expect(broken.locator('.activity-input')).toBeDisabled();

  const learning = await files.waitForJson(
    'learning.json',
    (value) => value.items?.[`session-demo:${tour.id}:activity:break`]?.lastRating === 'shaky',
  );
  expect(learning.items[`session-demo:${tour.id}:activity:break`].attempts).toBe(1);
});

test('keeps a puzzle open after a wrong retry instead of closing it as missed', async ({
  files,
  launch,
}) => {
  files.writeProfile({ ...PROFILE, quiz: { enabled: true, questions: 5 } });
  const session = await launch();
  const tour = demoTour(files.paths.workspace, 'session-demo', {
    activities: activities(),
    recall: Array.from({ length: 5 }, (_, index) => ({
      question: `Recall question ${index + 1}?`,
      answer: `Recall answer ${index + 1}.`,
      step: 0,
    })),
  });
  const frame = await session.startTour('session-demo', tour);

  const finish = frame.locator('.nav button.primary');
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }

  const cloze = frame.locator('.activity-item[data-kind="cloze"]');
  const input = cloze.locator('.activity-input');

  await input.fill('wrong');
  await cloze.locator('[data-activity-check]').click();
  await expect(cloze.locator('.activity-status')).toContainText('Try once more');
  await expect(cloze).toHaveAttribute('data-rated', 'false');
  await expect(input).toBeEnabled();

  await input.fill('still wrong');
  await cloze.locator('[data-activity-check]').click();
  await expect(cloze.locator('.activity-status')).toContainText(
    'The answer is attempts >= maxAttempts. Try it.',
  );
  await expect(cloze).toHaveAttribute('data-rated', 'false');
  await expect(input).toBeEnabled();

  await input.fill('attempts >= maxAttempts');
  await cloze.locator('[data-activity-check]').click();
  await expect(cloze).toHaveAttribute('data-rated', 'true');
  await expect(cloze.locator('.activity-status')).toContainText('Nearly there');

  const learning = await files.waitForJson(
    'learning.json',
    (value) => value.items?.[`session-demo:${tour.id}:activity:gap`]?.lastRating === 'shaky',
  );
  expect(learning.items[`session-demo:${tour.id}:activity:gap`].attempts).toBe(1);
});

test('keeps a free-text draft across a re-render', async ({ files, launch }) => {
  files.writeProfile({ ...PROFILE, quiz: { enabled: true, questions: 5 } });
  const session = await launch();
  const tour = demoTour(files.paths.workspace, 'session-demo', {
    activities: activities(),
    recall: Array.from({ length: 5 }, (_, index) => ({
      question: `Recall question ${index + 1}?`,
      answer: `Recall answer ${index + 1}.`,
      step: 0,
    })),
  });
  const frame = await session.startTour('session-demo', tour);

  const finish = frame.locator('.nav button.primary');
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }

  await expect(frame.locator('.activity-item')).toHaveCount(4);
  const broken = frame.locator('.activity-item[data-kind="what-breaks"]');
  const draft = 'It retries forever and the queue backs up.';
  await broken.locator('.activity-input').fill(draft);

  await solveOrder(frame);
  await expect(frame.locator('.activity-item[data-kind="order-flow"] .activity-status')).toContainText(
    'Locked in',
  );
  await expect(broken.locator('.activity-input')).toHaveValue(draft);

  await broken.locator('[data-activity-check-ai]').click();
  const check = await files.waitForJson(
    'sessions/session-demo/question.json',
    (value) => value.activity?.response === draft,
  );
  files.json('sessions/session-demo/answer.json', {
    id: 'answer-draft',
    text: 'Correct: the draft survived.',
    activity: { id: check.activity.id, verdict: 'correct' },
    at: Date.now(),
  });
  await expect(broken.locator('.activity-feedback')).toContainText('the draft survived');
  await expect(broken).toHaveAttribute('data-rated', 'true');

  const learning = await files.waitForJson(
    'learning.json',
    (value) => value.items?.[`session-demo:${tour.id}:activity:break`]?.lastRating === 'got-it',
  );
  expect(learning.items[`session-demo:${tour.id}:activity:break`]).toMatchObject({
    lastRating: 'got-it',
    lastAnswer: draft,
  });
});
