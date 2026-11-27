import { demoTour, expect, test } from '../support/harness';

test('picks up a fresh tour and annotates the first block', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, 'session-demo');
  const frame = await session.startTour('session-demo', tour);

  await expect(session.window.locator('.tab', { hasText: 'retry.ts' }).first()).toBeVisible({
    timeout: 30_000,
  });

  await expect(frame.locator('.eyebrow').first()).toContainText('Step 1 of 6');
  await expect(frame.locator('.card.step h3')).toHaveText('RetryPolicy and defaults');
  await expect(frame.locator('.intro h2')).toHaveText('Retry flaky document uploads');
  await expect(frame.locator('.section-tag .t')).toHaveText('Types');
  await expect(frame.locator('.section-chip')).toHaveCount(3);
  await expect(frame.locator('.progress.segmented .segment')).toHaveCount(3);
  await expect(frame.locator('.steps .outline-section')).toHaveCount(3);
  await expect(frame.locator('.steps .outline-heading .count')).toHaveText(['1 step', '3 steps', '2 steps']);
  await expect(frame.locator('.mermaid-block.rendered svg')).toBeVisible({ timeout: 30_000 });
  await expect(session.window.locator('.statusbar-item', { hasText: 'Tour 1/6' })).toBeVisible();

  const position = await files.waitForJson(
    'sessions/session-demo/position.json',
    (value) => value.tourId === tour.id && value.step === 1,
  );
  expect(position).toMatchObject({
    tourId: tour.id,
    step: 1,
    total: 6,
    line: 1,
    endLine: 13,
    section: 'Types',
    title: 'RetryPolicy and defaults',
  });
});

test('moves through sections with the keyboard, chips and buttons, then finishes', async ({
  files,
  launch,
}) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, 'session-demo');
  const frame = await session.startTour('session-demo', tour);
  await expect(frame.locator('.card.step h3')).toHaveText('RetryPolicy and defaults');

  await session.window.locator('.monaco-editor').first().click({ position: { x: 360, y: 260 } });
  await session.window.keyboard.press('Alt+]');

  await expect(frame.locator('.card.step h3')).toHaveText('withRetry loops with backoff');
  await expect(frame.locator('.eyebrow').first()).toContainText('Step 2 of 6');
  await expect(frame.locator('.eyebrow').first()).toContainText('Retry flaky document uploads');
  await expect(frame.locator('.section-tag .t')).toHaveText('Logic');
  await expect(frame.locator('.section-tag .count')).toHaveText('1 of 3');
  await expect(frame.locator('.section-summary')).toContainText('Failed uploads retry with growing waits');
  await expect(frame.locator('.nav .primary')).toHaveText('Next →');
  await files.waitForJson(
    'sessions/session-demo/position.json',
    (value) => value.tourId === tour.id && value.step === 2,
  );

  await session.window.keyboard.press('Alt+[');
  await expect(frame.locator('.card.step h3')).toHaveText('RetryPolicy and defaults');

  await frame.locator('.section-chip', { hasText: 'Logic' }).click();
  await expect(frame.locator('.card.step h3')).toHaveText('withRetry loops with backoff');

  await frame.locator('.nav .primary').click();
  await expect(frame.locator('.card.step h3')).toHaveText('uploadDocument opts in');

  await frame.locator('.nav .secondary').click();
  await expect(frame.locator('.card.step h3')).toHaveText('withRetry loops with backoff');

  await frame.locator('.step-link').last().click();
  await expect(frame.locator('.card.step h3')).toHaveText('Client errors fail fast');
  await expect(frame.locator('.nav .primary')).toHaveText('Finish ✓');

  await frame.locator('.nav .primary').click();
  await expect(frame.locator('.empty h2')).toHaveText('No tour running');
  await expect(session.window.locator('.statusbar-item', { hasText: 'Tour' })).toHaveCount(0);
  const ended = await files.waitForJson(
    'sessions/session-demo/position.json',
    (value) => value.tourId === tour.id && value.ended === true,
  );
  expect(ended).toMatchObject({ tourId: tour.id, ended: true });
  await expect.poll(() => session.notificationText(), { timeout: 15_000 }).toContain("That's the whole tour");
});

test('opens a diagram from the overview in a larger panel', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.startTour(
    'session-demo',
    demoTour(files.paths.workspace, 'session-demo'),
    '.mermaid-block.rendered svg',
  );
  await frame.locator('.mermaid-view').first().click();

  const panel = await session.findFrame('#root .mermaid-view svg');
  await expect(panel.locator('.mermaid-view svg')).toBeVisible({ timeout: 30_000 });
  await expect(session.window.locator('.tab', { hasText: 'Braniac diagram' })).toBeVisible();
});
