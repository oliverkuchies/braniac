import { demoTour, expect, test } from '../support/harness';

const SESSION_DEMO = 'session-demo';
const CARD_STEP_H3 = '.card.step h3';
const WITHRETRY_LOOPS_WITH_BACKOFF = 'withRetry loops with backoff';
const MONACO_EDITOR = '.monaco-editor';
const TOUR_SKELETON = '.tour-skeleton';
const RETRYPOLICY_AND_DEFAULTS = 'RetryPolicy and defaults';

function platformShortcut(mac: string, other: string): string {
  if (process.platform === 'darwin') {
    return mac;
  }
  return other;
}

test('re-anchors the playing tour when you edit its code', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO);
  const frame = await session.startTour(SESSION_DEMO, tour);

  await frame.locator('.nav .primary').click();
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(WITHRETRY_LOOPS_WITH_BACKOFF);
  await expect(frame.locator('.where')).toContainText('lines 21–35');

  const editor = session.window.locator(MONACO_EDITOR).first();
  await editor.click({ position: { x: 320, y: 220 } });
  await session.window.keyboard.press(platformShortcut('Meta+ArrowUp', 'Control+Home'));
  await session.window.keyboard.type('// inserted by the reader\n// second inserted line\n');

  await expect(frame.locator(TOUR_SKELETON)).toBeVisible();
  await expect(frame.locator(TOUR_SKELETON)).toBeHidden({ timeout: 20_000 });
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(WITHRETRY_LOOPS_WITH_BACKOFF);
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
  const tour = demoTour(files.paths.workspace, SESSION_DEMO);
  const frame = await session.startTour(SESSION_DEMO, tour);

  const editor = session.window.locator(MONACO_EDITOR).first();
  await editor.click({ position: { x: 320, y: 220 } });
  await session.window.keyboard.press(platformShortcut('Meta+ArrowDown', 'Control+End'));
  await session.window.keyboard.type('\n// appended by the reader\n');

  await expect(frame.locator(TOUR_SKELETON)).toBeVisible();
  await expect(frame.locator(TOUR_SKELETON)).toBeHidden({ timeout: 20_000 });
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(RETRYPOLICY_AND_DEFAULTS);
  await expect(frame.locator('.where')).toContainText('lines 1–13');
});

test('leaves the tour alone when a file outside it changes', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO);
  const frame = await session.startTour(SESSION_DEMO, tour);

  files.writeWorkspace('notes.txt', 'Not part of the tour.');
  await session.window.waitForTimeout(1500);
  await expect(frame.locator(TOUR_SKELETON)).toHaveCount(0);
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(RETRYPOLICY_AND_DEFAULTS);
});
