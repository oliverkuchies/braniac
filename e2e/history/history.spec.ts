import { join } from 'node:path';
import { demoTour, expect, test, type BraniacFiles, type Tour } from '../support/harness';

const MINUTE = 60_000;

function historyTour(
  files: BraniacFiles,
  sessionId: string,
  id: string,
  title: string,
  ageMs: number,
  overrides: Partial<Tour> = {},
): Tour {
  const tour = demoTour(files.paths.workspace, sessionId, {
    id,
    title,
    createdAt: Date.now() - ageMs,
    ...overrides,
  });
  files.writeHistoryTour(sessionId, tour);
  return tour;
}

function seedSession(
  files: BraniacFiles,
  sessionId: string,
  title: string,
  cwd: string,
  tours: Tour[],
): void {
  files.writeSession(sessionId, {
    sessionId,
    cwd,
    title,
    startedAt: Math.min(...tours.map((tour) => tour.createdAt)) - 10 * MINUTE,
    updatedAt: Math.max(...tours.map((tour) => tour.createdAt)),
  });
}

test('lists this project by default, splits by folder, and switches to all projects', async ({
  files,
  launch,
}) => {
  files.writeProfile();
  const demo = historyTour(files, 'session-demo', 'tour-past-1', 'Retry flaky uploads', 3 * MINUTE);
  historyTour(files, 'session-demo', 'tour-past-0', 'Upload progress events', 31 * MINUTE);
  seedSession(files, 'session-demo', 'Uploads fail on flaky hotel wifi', files.paths.workspace, [demo]);
  const src = historyTour(files, 'session-src', 'tour-src', 'Controller validation', 20 * MINUTE, {
    cwd: join(files.paths.workspace, 'src'),
  });
  seedSession(files, 'session-src', 'Add a Nest controller', join(files.paths.workspace, 'src'), [src]);
  const other = historyTour(files, 'session-other', 'tour-other', 'Outside service work', 10 * MINUTE, {
    cwd: '/Users/dev/code/other-service',
  });
  seedSession(files, 'session-other', 'Work in another repo', '/Users/dev/code/other-service', [other]);

  const session = await launch();
  const frame = await session.openGuide('.history-session');

  await expect(frame.locator('.history-session')).toHaveCount(2);
  await expect(frame.locator('.history-session').first()).toContainText('Uploads fail on flaky hotel wifi');
  await expect(frame.locator('.history-session').first()).toContainText('2 tours');
  await expect(frame.locator('.history-session').first()).toContainText('uploads-service');
  await expect(frame.locator('.history-session').nth(1)).toContainText('Add a Nest controller');
  await expect(frame.locator('.history-session').nth(1)).toContainText('src');
  await expect(
    frame.locator('.history-link', { hasText: 'Retry flaky uploads' }).locator('[title="6 steps"]'),
  ).toBeVisible();  await expect(frame.locator('.scope-toggle button.on')).toHaveText('This project');

  await frame.locator('.scope-toggle button', { hasText: 'All projects' }).click();
  await expect(frame.locator('.history-session')).toHaveCount(3);
  await expect(frame.locator('.history-session', { hasText: 'Work in another repo' })).toContainText(
    'code/other-service',
  );
  await expect(frame.locator('.scope-toggle button.on')).toHaveText('All projects');

  await frame.locator('.scope-toggle button', { hasText: 'This project' }).click();
  await expect(frame.locator('.history-session')).toHaveCount(2);
});

test('says how many sessions are under All projects when this one has none', async ({ files, launch }) => {
  files.writeProfile();
  const other = historyTour(files, 'session-other', 'tour-other', 'Outside service work', 10 * MINUTE, {
    cwd: '/Users/dev/code/other-service',
  });
  seedSession(files, 'session-other', 'Work in another repo', '/Users/dev/code/other-service', [other]);

  const session = await launch();
  const frame = await session.openGuide('.history-empty');

  await expect(frame.locator('.history-empty')).toContainText('No past tours for this project yet');
  await expect(frame.locator('.history-empty')).toContainText(
    '1 session from other projects is under All projects',
  );
  await frame.locator('.scope-toggle button', { hasText: 'All projects' }).click();
  await expect(frame.locator('.history-session')).toHaveCount(1);
  await expect(frame.locator('.history-session')).toContainText('Work in another repo');
});

test('splits a session that changed folders into one card per cwd', async ({ files, launch }) => {
  files.writeProfile();
  const first = historyTour(files, 'session-split', 'tour-a', 'Toured in the root', 5 * MINUTE);
  const second = historyTour(files, 'session-split', 'tour-b', 'Toured in src', MINUTE, {
    cwd: join(files.paths.workspace, 'src'),
  });
  files.writeSession('session-split', {
    sessionId: 'session-split',
    cwd: files.paths.workspace,
    title: "A session that cd'd",
    startedAt: first.createdAt - 10 * MINUTE,
    updatedAt: second.createdAt,
  });
  void first;

  const session = await launch();
  const frame = await session.openGuide('.history-session');

  await expect(frame.locator('.history-session')).toHaveCount(2);
  const cards = frame.locator('.history-session');
  await expect(cards.first()).toContainText("A session that cd'd");
  await expect(cards.first()).toContainText('src');
  await expect(cards.nth(1)).toContainText("A session that cd'd");
  await expect(cards.nth(1)).toContainText('uploads-service');
  const keys = await cards.evaluateAll((elements) => elements.map((element) => element.getAttribute('data-key')));
  expect(new Set(keys).size).toBe(2);
});

test('replays a past tour with its saved questions, answers and a Replay badge', async ({ files, launch }) => {
  files.writeProfile();
  const past = historyTour(files, 'session-demo', 'tour-past-1', 'Retry flaky uploads', 3 * MINUTE);
  seedSession(files, 'session-demo', 'Uploads fail on flaky hotel wifi', files.paths.workspace, [past]);
  files.json(`sessions/session-demo/history/${past.id}.qa.json`, [
    {
      id: 'q1',
      question: 'Why return await instead of just return?',
      answer: 'Without `await`, the promise rejects after the function has left the `try`.',
      file: join(files.paths.workspace, 'src/uploads/retry.ts'),
      line: 25,
    },
    {
      id: 'q2',
      question: 'Would a 429 retry?',
      file: join(files.paths.workspace, 'src/uploads/retry.ts'),
      line: 15,
      endLine: 17,
    },
  ]);

  const session = await launch();
  const frame = await session.openGuide('.history-session');
  await frame.locator('.history-link', { hasText: 'Retry flaky uploads' }).click();

  await expect(frame.locator('.badge')).toContainText('Replay');
  await expect(frame.locator('.card.step h3')).toHaveText('RetryPolicy and defaults');
  await expect(frame.locator('.qa h4')).toHaveText('Questions');
  await expect(frame.locator('.qa .exchange')).toHaveCount(2);
  await expect(frame.locator('.qa .question').first()).toContainText('Would a 429 retry?');
  await expect(frame.locator('.qa .answer').first()).toContainText('Still waiting');
  await expect(frame.locator('.qa .answer').nth(1)).toContainText('the promise rejects');
  await expect(frame.locator('.history-tours li.current .history-link')).toContainText('Retry flaky uploads');

  const position = await files.waitForJson(
    'sessions/session-demo/position.json',
    (value) => value.tourId === past.id && value.step === 1,
  );
  expect(position).toMatchObject({ tourId: past.id, step: 1, total: 6 });

  await frame.locator('.step-link').nth(1).click();
  await expect(frame.locator('.card.step h3')).toHaveText('withRetry loops with backoff');
  await expect(frame.locator('.badge')).toContainText('Replay');
});

test('quick pick lists only this project and replays the chosen tour', async ({ files, launch }) => {
  files.writeProfile();
  const demo = historyTour(files, 'session-demo', 'tour-past-1', 'Retry flaky uploads', 3 * MINUTE);
  seedSession(files, 'session-demo', 'Uploads fail on flaky hotel wifi', files.paths.workspace, [demo]);
  const other = historyTour(files, 'session-other', 'tour-other', 'Outside service work', 10 * MINUTE, {
    cwd: '/Users/dev/code/other-service',
  });
  seedSession(files, 'session-other', 'Work in another repo', '/Users/dev/code/other-service', [other]);

  const session = await launch();
  const frame = await session.openGuide('.history-session');

  await session.window.getByRole('button', { name: 'Braniac: Past Tours in This Project' }).click();
  const list = session.window.locator('.quick-input-list');
  await expect(list).toContainText('Uploads fail on flaky hotel wifi · uploads-service');
  await expect(list).toContainText('Retry flaky uploads');
  await expect(list).not.toContainText('Work in another repo');

  await session.pick('Retry flaky uploads');
  await expect(frame.locator('.badge')).toContainText('Replay');
  await expect(frame.locator('.card.step h3')).toHaveText('RetryPolicy and defaults');
});
