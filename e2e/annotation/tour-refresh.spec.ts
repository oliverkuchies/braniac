import { demoTour, expect, test } from '../support/harness';

test('re-anchors the playing tour when you edit its code', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, 'session-demo');
  const frame = await session.startTour('session-demo', tour);

  await frame.locator('.nav .primary').click();
  await expect(frame.locator('.card.step h3')).toHaveText('withRetry loops with backoff');
  await expect(frame.locator('.where')).toContainText('lines 21–35');

  const editor = session.window.locator('.monaco-editor').first();
  await editor.click({ position: { x: 320, y: 220 } });
  await session.window.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowUp' : 'Control+Home');
  await session.window.keyboard.type('// inserted by the reader\n// second inserted line\n');

  await expect(frame.locator('.tour-skeleton')).toBeVisible();
  await expect(frame.locator('.tour-skeleton')).toBeHidden({ timeout: 20_000 });
  await expect(frame.locator('.card.step h3')).toHaveText('withRetry loops with backoff');
  await expect(frame.locator('.where')).toContainText('lines 23–37');

  const saved = await files.waitForJson(
    `sessions/session-demo/history/${tour.id}.json`,
    (value) => value.steps?.[1]?.line === 23,
  );
  expect(saved.steps[1]).toMatchObject({
    line: 23,
    endLine: 37,
    code: 'export async function withRetry<T>(task: () => Promise<T>, policy: RetryPolicy = DEFAULT_POLICY): Promise<T> {',
  });
});

test('clears the skeleton when an edit does not move any step', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, 'session-demo');
  const frame = await session.startTour('session-demo', tour);

  const editor = session.window.locator('.monaco-editor').first();
  await editor.click({ position: { x: 320, y: 220 } });
  await session.window.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End');
  await session.window.keyboard.type('\n// appended by the reader\n');

  await expect(frame.locator('.tour-skeleton')).toBeVisible();
  await expect(frame.locator('.tour-skeleton')).toBeHidden({ timeout: 20_000 });
  await expect(frame.locator('.card.step h3')).toHaveText('RetryPolicy and defaults');
  await expect(frame.locator('.where')).toContainText('lines 1–13');
});

test('leaves the tour alone when a file outside it changes', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, 'session-demo');
  const frame = await session.startTour('session-demo', tour);

  files.writeWorkspace('notes.txt', 'Not part of the tour.');
  await session.window.waitForTimeout(1500);
  await expect(frame.locator('.tour-skeleton')).toHaveCount(0);
  await expect(frame.locator('.card.step h3')).toHaveText('RetryPolicy and defaults');
});
