import { demoTour, expect, test } from '../support/harness';

const SESSION_DEMO = 'session-demo';
const CODELENS_DECORATION = '.codelens-decoration';
const NEXT_LOGIC = 'Next: Logic';
const CARD_STEP_H3 = '.card.step h3';
const CODELENS_DECORATION_A = '.codelens-decoration a';
const VIEW_LINE = '.view-line';
const MONACO_HOVER = '.monaco-hover';
const PENDINGUPLOADS_SKIPS_DONE_FILES = 'pendingUploads skips done files';
const QUICK_INPUT_LIST = '.quick-input-list';

const WINDOW_CORNER = { x: 1400, y: 820 };

test('shows the editor CodeLens and moves through it', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.startTour(SESSION_DEMO, demoTour(files.paths.workspace, SESSION_DEMO));
  const lens = session.window.locator(CODELENS_DECORATION);

  await expect(lens).toContainText('Types · Step 1/6');
  await expect(lens).toContainText('Steps');
  await expect(lens).toContainText(NEXT_LOGIC);
  await expect(lens).toContainText('Ask');
  await expect(lens).toContainText('End tour');
  await expect(lens.locator('a', { hasText: 'Back' })).toHaveCount(0);

  await lens.locator('a', { hasText: NEXT_LOGIC }).click();
  await expect(frame.locator(CARD_STEP_H3)).toHaveText('withRetry loops with backoff');
  await expect(session.window.locator(CODELENS_DECORATION)).toContainText('Logic · Step 2/6');
  await expect(session.window.locator(CODELENS_DECORATION_A, { hasText: 'Back' })).toBeVisible();
});

test('shows a hover with the step title and the guide link', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.startTour(SESSION_DEMO, demoTour(files.paths.workspace, SESSION_DEMO));

  await session.window.locator(VIEW_LINE).first().hover();
  const hover = session.window.locator(MONACO_HOVER).filter({ hasText: 'Step 1/6' });
  await expect(hover).toBeVisible();
  await expect(hover).toContainText('Step 1/6 · Types · RetryPolicy and defaults');
  await expect(hover).toContainText('retry.ts · lines 1–13');
  await expect(hover).toContainText('Describes how hard to retry');
  await expect(hover).toContainText('Open the guide');

  await frame.locator('.step-link').nth(3).click();
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(PENDINGUPLOADS_SKIPS_DONE_FILES);
  await session.window.locator(VIEW_LINE).nth(2).hover();
  await expect(session.window.locator(MONACO_HOVER).filter({ hasText: 'Complexity' })).toContainText(
    'Complexity: time O(n + m) · space O(m)',
  );
});

test('highlights the whole block and clears it when the tour ends', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.startTour(SESSION_DEMO, demoTour(files.paths.workspace, SESSION_DEMO));

  const highlighted = () =>
    session.window.locator('.view-overlays .cdr').evaluateAll(
      (elements) =>
        elements.filter((element) => {
          const style = getComputedStyle(element);
          return style.borderLeftWidth === '3px' && style.backgroundColor === 'rgba(250, 204, 21, 0.1)';
        }).length,
    );
  await expect.poll(highlighted, { timeout: 20_000 }).toBeGreaterThanOrEqual(13);

  await session.window.mouse.move(WINDOW_CORNER.x, WINDOW_CORNER.y);
  await session.window.locator(CODELENS_DECORATION_A, { hasText: 'End tour' }).click();
  await expect(frame.locator('.empty h2')).toHaveText('No tour running');
  await expect.poll(highlighted).toBe(0);
});

test('jumps to a step through the quick pick with section separators', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO);
  const frame = await session.startTour(SESSION_DEMO, tour);

  await session.runCommand('Braniac: Go to Tour Step');
  await expect(session.window.locator(QUICK_INPUT_LIST)).toContainText('Types');
  await expect(session.window.locator(QUICK_INPUT_LIST)).toContainText('Logic');
  await expect(session.window.locator(QUICK_INPUT_LIST)).toContainText('Tests');
  await expect(session.window.locator(QUICK_INPUT_LIST)).toContainText(PENDINGUPLOADS_SKIPS_DONE_FILES);

  await session.pick('pendingUploads');
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(PENDINGUPLOADS_SKIPS_DONE_FILES);
  await expect(session.window.locator(CODELENS_DECORATION)).toContainText('Logic · Step 4/6');
  const position = await files.waitForJson(
    'sessions/session-demo/position.json',
    (value) => value.tourId === tour.id && value.step === 4,
  );
  expect(position).toMatchObject({ step: 4, total: 6, section: 'Logic', title: PENDINGUPLOADS_SKIPS_DONE_FILES });
});
