import { join } from 'node:path';
import { demoTour, expect, test } from '../support/harness';

const RETRY = 'src/uploads/retry.ts';

test('asks from the Ask Braniac bar in the sidebar', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, 'session-demo');
  const frame = await session.startTour('session-demo', tour);

  await expect(frame.locator('#ask-bar')).toBeVisible();
  await frame.locator('#ask-input').fill('Why is the await needed?');
  await frame.locator('#ask-submit').click();

  const question = await files.waitForJson(
    'sessions/session-demo/question.json',
    (value) => value.question === 'Why is the await needed?',
  );
  expect(question).toMatchObject({
    tourId: tour.id,
    question: 'Why is the await needed?',
    file: join(files.paths.workspace, RETRY),
    line: 1,
    endLine: 13,
    step: 1,
    total: 6,
  });
  await expect(frame.locator('#ask-input')).toHaveValue('');
});

test('relays a question, shows the answer under Questions and saves both', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, 'session-demo');
  const frame = await session.startTour('session-demo', tour);

  await session.runCommand('Braniac: Ask Braniac a Question');
  await expect(session.window.locator('.quick-input-widget')).toContainText('Ask Braniac about retry.ts, lines 1–13');
  const input = await session.quickInput();
  await input.fill('Why is the await needed?');
  await session.window.keyboard.press('Enter');

  const question = await files.waitForJson(
    'sessions/session-demo/question.json',
    (value) => value.question === 'Why is the await needed?',
  );
  expect(question).toMatchObject({
    tourId: tour.id,
    question: 'Why is the await needed?',
    file: join(files.paths.workspace, RETRY),
    line: 1,
    endLine: 13,
    step: 1,
    total: 6,
    stepTitle: 'RetryPolicy and defaults',
    section: 'Types',
  });
  expect(question.code).toContain('export type RetryPolicy = {');
  expect(question.askedAt).toBeGreaterThan(Date.now() - 60_000);

  await expect(frame.locator('.qa h4')).toHaveText('Questions');
  await expect(frame.locator('.qa .question')).toHaveText('Why is the await needed?');
  await expect(frame.locator('.qa .answer-skeleton')).toHaveAttribute('aria-label', 'Braniac is thinking');
  await expect(frame.locator('.qa .answer-skeleton .skeleton-line')).toHaveCount(3);
  await files.waitForJson(
    `sessions/session-demo/history/${tour.id}.qa.json`,
    (saved) => Array.isArray(saved) && saved[0]?.question === 'Why is the await needed?',
  );

  files.json('sessions/session-demo/answer.json', {
    id: `answer-${Date.now()}`,
    text: 'Without `await`, the rejection escapes the `try`, so the `catch` never sees it and nothing retries.',
    file: join(files.paths.workspace, RETRY),
    line: 24,
    endLine: 26,
    glossary: [{ term: 'rejection', definition: 'A promise that settled as failed.' }],
    at: Date.now(),
  });

  await expect(frame.locator('.qa .answer')).toContainText('the rejection escapes the');
  await expect(frame.locator('.qa .answer')).toContainText('nothing retries');
  await expect(frame.locator('.qa .answer-skeleton')).toHaveCount(0);
  await expect(frame.locator('.qa h4', { hasText: 'Updates from Claude' })).toHaveCount(0);
  await expect(frame.locator('.qa .term[data-term="rejection"]')).toBeVisible();

  const saved = await files.waitForJson(
    `sessions/session-demo/history/${tour.id}.qa.json`,
    (value) => Array.isArray(value) && typeof value[0]?.answer === 'string',
  );
  expect(saved[0]).toMatchObject({
    id: expect.any(String),
    question: 'Why is the await needed?',
    answer: expect.stringContaining('nothing retries'),
    file: join(files.paths.workspace, RETRY),
    line: 24,
    endLine: 26,
  });
  expect(saved[0].glossary).toEqual([{ term: 'rejection', definition: 'A promise that settled as failed.' }]);
});

test('shows an unsolicited answer as an update, not a question', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, 'session-demo');
  const frame = await session.startTour('session-demo', tour);

  files.json('sessions/session-demo/answer.json', {
    id: `answer-${Date.now()}`,
    text: 'A correction Claude sends on its own: `http` 429 is a client error, not a server error.',
    file: join(files.paths.workspace, RETRY),
    line: 15,
    endLine: 17,
    at: Date.now(),
  });

  await expect(frame.locator('.qa.updates h4')).toHaveText('Updates from Claude');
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
  const tour = demoTour(files.paths.workspace, 'session-demo');
  const frame = await session.startTour('session-demo', tour);

  files.json('sessions/another-session/answer.json', {
    id: 'answer-other',
    text: 'This belongs to another Claude session.',
    at: Date.now(),
  });
  files.json('sessions/session-demo/answer.json', {
    id: 'answer-old',
    text: 'This answer predates the window.',
    at: Date.now() - 10 * 60_000,
  });
  await session.window.waitForTimeout(2500);

  await expect(frame.locator('.qa')).toHaveCount(0);
  await expect(frame.locator('.card.step h3')).toHaveText('RetryPolicy and defaults');
  expect(files.exists('sessions/another-session/history')).toBe(false);
});

test('warns when there is no Claude session to ask', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  await session.openFile('retry.ts');
  await session.runCommand('Braniac: Ask Braniac a Question');

  await expect
    .poll(() => session.notificationText(), { timeout: 15_000 })
    .toContain('No Claude Code session to ask yet');
  expect(files.exists('sessions/session-demo/question.json')).toBe(false);
});
