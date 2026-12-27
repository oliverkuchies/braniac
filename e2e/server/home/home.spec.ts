import { expect, test } from '../../support/serverHarness';

const HISTORY_SESSION = '.history-session';
const SESSION_NEW = 'session-new';
const A_NEW_SESSION = 'A new session';

test('shows the brain cells card and an empty history', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.openGuide('.empty');

  await expect(frame.locator('.empty h2')).toHaveText('No tour running');
  await expect(frame.locator('.empty')).toContainText('/braniac:tour');
  await expect(frame.locator('.points-card')).toContainText('Your brain cells');
  await expect(frame.locator('.interests')).toHaveCount(0);
  await expect(frame.locator('.brand-settings')).toBeVisible();
  await expect(frame.locator('.history-empty')).toContainText('No past tours for this project yet');
  await expect(frame.locator(HISTORY_SESSION)).toHaveCount(0);
});

test('refreshes the past sessions from the refresh button', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.openGuide('.empty');
  await expect(frame.locator(HISTORY_SESSION)).toHaveCount(0);

  files.writeHistoryTour(SESSION_NEW, {
    id: 'tour-new',
    sessionId: SESSION_NEW,
    title: 'A new past tour',
    cwd: files.paths.workspace,
    createdAt: Date.now(),
    steps: [
      {
        file: files.paths.workspace + '/src/uploads/retry.ts',
        line: 1,
        code: 'export type RetryPolicy = {',
        what: 'A past step.',
      },
    ],
  });
  files.writeSession(SESSION_NEW, {
    sessionId: SESSION_NEW,
    cwd: files.paths.workspace,
    title: A_NEW_SESSION,
    startedAt: Date.now(),
    updatedAt: Date.now(),
  });

  await frame.locator('[data-action="refreshHistory"]').click();
  await expect(frame.locator(HISTORY_SESSION)).toHaveCount(1);
  await expect(frame.locator(HISTORY_SESSION)).toContainText(A_NEW_SESSION);
});
