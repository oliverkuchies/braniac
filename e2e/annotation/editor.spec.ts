import { demoTour, expect, test } from '../support/harness';

const WINDOW_CORNER = { x: 1400, y: 820 };

test('shows the editor CodeLens and moves through it', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.startTour('session-demo', demoTour(files.paths.workspace, 'session-demo'));
  const lens = session.window.locator('.codelens-decoration');

  await expect(lens).toContainText('Types · Step 1/6');
  await expect(lens).toContainText('Steps');
  await expect(lens).toContainText('Next: Logic');
  await expect(lens).toContainText('Ask');
  await expect(lens).toContainText('End tour');
  await expect(lens.locator('a', { hasText: 'Back' })).toHaveCount(0);

  await lens.locator('a', { hasText: 'Next: Logic' }).click();
  await expect(frame.locator('.card.step h3')).toHaveText('withRetry loops with backoff');
  await expect(session.window.locator('.codelens-decoration')).toContainText('Logic · Step 2/6');
  await expect(session.window.locator('.codelens-decoration a', { hasText: 'Back' })).toBeVisible();
});

test('shows a hover with the step title and the guide link', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.startTour('session-demo', demoTour(files.paths.workspace, 'session-demo'));

  await session.window.locator('.view-line').first().hover();
  const hover = session.window.locator('.monaco-hover').filter({ hasText: 'Step 1/6' });
  await expect(hover).toBeVisible();
  await expect(hover).toContainText('Step 1/6 · Types · RetryPolicy and defaults');
  await expect(hover).toContainText('retry.ts · lines 1–13');
  await expect(hover).toContainText('Describes how hard to retry');
  await expect(hover).toContainText('Open the guide');

  await frame.locator('.step-link').nth(3).click();
  await expect(frame.locator('.card.step h3')).toHaveText('pendingUploads skips done files');
  await session.window.locator('.view-line').nth(2).hover();
  await expect(session.window.locator('.monaco-hover').filter({ hasText: 'Complexity' })).toContainText(
    'Complexity: time O(n + m) · space O(m)',
  );
});

test('highlights the whole block and clears it when the tour ends', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.startTour('session-demo', demoTour(files.paths.workspace, 'session-demo'));

  const highlighted = () =>
    session.window.locator('.view-overlays .cdr').evaluateAll((elements) =>
      elements.filter((element) => {
        const style = getComputedStyle(element);
        return style.borderLeftWidth === '3px' && style.backgroundColor === 'rgba(250, 204, 21, 0.1)';
      }).length,
    );
  await expect.poll(highlighted, { timeout: 20_000 }).toBeGreaterThanOrEqual(13);

  await session.window.mouse.move(WINDOW_CORNER.x, WINDOW_CORNER.y);
  await session.window.locator('.codelens-decoration a', { hasText: 'End tour' }).click();
  await expect(frame.locator('.empty h2')).toHaveText('No tour running');
  await expect.poll(highlighted).toBe(0);
});

test('jumps to a step through the quick pick with section separators', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, 'session-demo');
  const frame = await session.startTour('session-demo', tour);

  await session.runCommand('Braniac: Go to Tour Step');
  await expect(session.window.locator('.quick-input-list')).toContainText('Types');
  await expect(session.window.locator('.quick-input-list')).toContainText('Logic');
  await expect(session.window.locator('.quick-input-list')).toContainText('Tests');
  await expect(session.window.locator('.quick-input-list')).toContainText('pendingUploads skips done files');

  await session.pick('pendingUploads');
  await expect(frame.locator('.card.step h3')).toHaveText('pendingUploads skips done files');
  await expect(session.window.locator('.codelens-decoration')).toContainText('Logic · Step 4/6');
  const position = await files.waitForJson(
    'sessions/session-demo/position.json',
    (value) => value.tourId === tour.id && value.step === 4,
  );
  expect(position).toMatchObject({ step: 4, total: 6, section: 'Logic', title: 'pendingUploads skips done files' });
});
