import { expect, test } from '../support/harness';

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
  await expect(frame.locator('.history-session')).toHaveCount(0);
});

test('refreshes the past sessions from the refresh button', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.openGuide('.empty');
  await expect(frame.locator('.history-session')).toHaveCount(0);

  files.writeHistoryTour('session-new', {
    id: 'tour-new',
    sessionId: 'session-new',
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
  files.writeSession('session-new', {
    sessionId: 'session-new',
    cwd: files.paths.workspace,
    title: 'A new session',
    startedAt: Date.now(),
    updatedAt: Date.now(),
  });

  await frame.locator('[data-action="refreshHistory"]').click();
  await expect(frame.locator('.history-session')).toHaveCount(1);
  await expect(frame.locator('.history-session')).toContainText('A new session');
});
