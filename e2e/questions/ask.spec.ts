import { join } from 'node:path';

import { demoTour, expect, test } from '../support/harness';

const SESSION_DEMO = 'session-demo';
const ASK_INPUT = '#ask-input';
const WHY_IS_THE_AWAIT_NEEDED = 'Why is the await needed?';
const SESSIONS_SESSION_DEMO_QUESTION_JSON = 'sessions/session-demo/question.json';
const BRANIAC_ASK_BRANIAC_A_QUESTION = 'Braniac: Ask Braniac a Question';
const RETRYPOLICY_AND_DEFAULTS = 'RetryPolicy and defaults';
const QA_ANSWER_SKELETON = '.qa .answer-skeleton';
const SESSIONS_SESSION_DEMO_ANSWER_JSON = 'sessions/session-demo/answer.json';
const A_PROMISE_THAT_SETTLED_AS_FAILED = 'A promise that settled as failed.';
const QA_ANSWER = '.qa .answer';
const NOTHING_RETRIES = 'nothing retries';
const UPDATES_FROM_CLAUDE = 'Updates from Claude';

const RETRY = 'src/uploads/retry.ts';

test('asks from the Ask Braniac bar in the sidebar', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO);
  const frame = await session.startTour(SESSION_DEMO, tour);

  await expect(frame.locator('#ask-bar')).toBeVisible();
  await frame.locator(ASK_INPUT).fill(WHY_IS_THE_AWAIT_NEEDED);
  await frame.locator('#ask-submit').click();

  const question = await files.waitForJson(
    SESSIONS_SESSION_DEMO_QUESTION_JSON,
    (value) => value.question === WHY_IS_THE_AWAIT_NEEDED,
  );
  expect(question).toMatchObject({
    tourId: tour.id,
    question: WHY_IS_THE_AWAIT_NEEDED,
    file: join(files.paths.workspace, RETRY),
    line: 1,
    endLine: 13,
    step: 1,
    total: 6,
  });
  await expect(frame.locator(ASK_INPUT)).toHaveValue('');
});

test('relays a question, shows the answer under Questions and saves both', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO);
  const frame = await session.startTour(SESSION_DEMO, tour);

  await session.runCommand(BRANIAC_ASK_BRANIAC_A_QUESTION);
  await expect(session.window.locator('.quick-input-widget')).toContainText('Ask Braniac about retry.ts, lines 1–13');
  const input = await session.quickInput();
  await input.fill(WHY_IS_THE_AWAIT_NEEDED);
  await session.window.keyboard.press('Enter');

  const question = await files.waitForJson(
    SESSIONS_SESSION_DEMO_QUESTION_JSON,
    (value) => value.question === WHY_IS_THE_AWAIT_NEEDED,
  );
  expect(question).toMatchObject({
    tourId: tour.id,
    question: WHY_IS_THE_AWAIT_NEEDED,
    file: join(files.paths.workspace, RETRY),
    line: 1,
    endLine: 13,
    step: 1,
    total: 6,
    stepTitle: RETRYPOLICY_AND_DEFAULTS,
    section: 'Types',
  });
  expect(question.code).toContain('export type RetryPolicy = {');
  expect(question.askedAt).toBeGreaterThan(Date.now() - 60_000);

  await expect(frame.locator('.qa h4')).toHaveText('Questions');
  await expect(frame.locator('.qa .question')).toHaveText(WHY_IS_THE_AWAIT_NEEDED);
  await expect(frame.locator(QA_ANSWER_SKELETON)).toHaveAttribute('aria-label', 'Braniac is thinking');
  await expect(frame.locator('.qa .answer-skeleton .skeleton-line')).toHaveCount(3);
  await files.waitForJson(
    `sessions/session-demo/history/${tour.id}.qa.json`,
    (saved) => Array.isArray(saved) && saved[0]?.question === WHY_IS_THE_AWAIT_NEEDED,
  );

  files.json(SESSIONS_SESSION_DEMO_ANSWER_JSON, {
    id: `answer-${Date.now()}`,
    text: 'Without `await`, the rejection escapes the `try`, so the `catch` never sees it and nothing retries.',
    file: join(files.paths.workspace, RETRY),
    line: 24,
    endLine: 26,
    glossary: [{ term: 'rejection', definition: A_PROMISE_THAT_SETTLED_AS_FAILED }],
    at: Date.now(),
  });

  await expect(frame.locator(QA_ANSWER)).toContainText('the rejection escapes the');
  await expect(frame.locator(QA_ANSWER)).toContainText(NOTHING_RETRIES);
  await expect(frame.locator(QA_ANSWER_SKELETON)).toHaveCount(0);
  await expect(frame.locator('.qa h4', { hasText: UPDATES_FROM_CLAUDE })).toHaveCount(0);
  await expect(frame.locator('.qa .term[data-term="rejection"]')).toBeVisible();

  const saved = await files.waitForJson(
    `sessions/session-demo/history/${tour.id}.qa.json`,
    (value) => Array.isArray(value) && typeof value[0]?.answer === 'string',
  );
  expect(saved[0]).toMatchObject({
    id: expect.any(String),
    question: WHY_IS_THE_AWAIT_NEEDED,
    answer: expect.stringContaining(NOTHING_RETRIES),
    file: join(files.paths.workspace, RETRY),
    line: 24,
    endLine: 26,
  });
  expect(saved[0].glossary).toEqual([{ term: 'rejection', definition: A_PROMISE_THAT_SETTLED_AS_FAILED }]);
});

test('shows an unsolicited answer as an update, not a question', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO);
  const frame = await session.startTour(SESSION_DEMO, tour);

  files.json(SESSIONS_SESSION_DEMO_ANSWER_JSON, {
    id: `answer-${Date.now()}`,
    text: 'A correction Claude sends on its own: `http` 429 is a client error, not a server error.',
    file: join(files.paths.workspace, RETRY),
    line: 15,
    endLine: 17,
    at: Date.now(),
  });

  await expect(frame.locator('.qa.updates h4')).toHaveText(UPDATES_FROM_CLAUDE);
  await expect(frame.locator('.qa.updates .answer')).toContainText('429 is a client error');
  await expect(frame.locator('.qa h4', { hasText: 'Questions' })).toHaveCount(0);

  const saved = await files.waitForJson(
    `sessions/session-demo/history/${tour.id}.qa.json`,
    (value) => Array.isArray(value) && typeof value[0]?.answer === 'string',
  );
  expect(saved[0].question).toBeUndefined();
});

test('ignores answers for other sessions and answers older than the window', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO);
  const frame = await session.startTour(SESSION_DEMO, tour);

  files.json('sessions/another-session/answer.json', {
    id: 'answer-other',
    text: 'This belongs to another Claude session.',
    at: Date.now(),
  });
  files.json(SESSIONS_SESSION_DEMO_ANSWER_JSON, {
    id: 'answer-old',
    text: 'This answer predates the window.',
    at: Date.now() - 10 * 60_000,
  });
  await session.window.waitForTimeout(2500);

  await expect(frame.locator('.qa')).toHaveCount(0);
  await expect(frame.locator('.card.step h3')).toHaveText(RETRYPOLICY_AND_DEFAULTS);
  expect(files.exists('sessions/another-session/history')).toBe(false);
});

test('warns when there is no Claude session to ask', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  await session.openFile('retry.ts');
  await session.runCommand(BRANIAC_ASK_BRANIAC_A_QUESTION);

  await expect
    .poll(() => session.notificationText(), { timeout: 15_000 })
    .toContain('No Claude Code session to ask yet');
  expect(files.exists(SESSIONS_SESSION_DEMO_QUESTION_JSON)).toBe(false);
});
