import { demoTour, expect, test } from '../support/harness';

const SESSION_DEMO = 'session-demo';
const CARD_STEP_H3 = '.card.step h3';
const RETRYPOLICY_AND_DEFAULTS = 'RetryPolicy and defaults';
const RETRY_FLAKY_DOCUMENT_UPLOADS = 'Retry flaky document uploads';
const SECTION_TAG_T = '.section-tag .t';
const SECTION_CHIP = '.section-chip';
const MERMAID_BLOCK_RENDERED_SVG = '.mermaid-block.rendered svg';
const STATUSBAR_ITEM = '.statusbar-item';
const SESSIONS_SESSION_DEMO_POSITION_JSON = 'sessions/session-demo/position.json';
const WITHRETRY_LOOPS_WITH_BACKOFF = 'withRetry loops with backoff';
const NAV_PRIMARY = '.nav .primary';

test('picks up a fresh tour and annotates the first block', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO);
  const frame = await session.startTour(SESSION_DEMO, tour);

  await expect(session.window.locator('.tab', { hasText: 'retry.ts' }).first()).toBeVisible({
    timeout: 30_000,
  });

  await expect(frame.locator('.eyebrow').first()).toContainText('Step 1 of 6');
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(RETRYPOLICY_AND_DEFAULTS);
  await expect(frame.locator('.intro h2')).toHaveText(RETRY_FLAKY_DOCUMENT_UPLOADS);
  await expect(frame.locator(SECTION_TAG_T)).toHaveText('Types');
  await expect(frame.locator(SECTION_CHIP)).toHaveCount(3);
  await expect(frame.locator('.progress.segmented .segment')).toHaveCount(3);
  await expect(frame.locator('.steps .outline-section')).toHaveCount(3);
  await expect(frame.locator('.steps .outline-heading .count')).toHaveText(['1 step', '3 steps', '2 steps']);
  await expect(frame.locator(MERMAID_BLOCK_RENDERED_SVG)).toBeVisible({ timeout: 30_000 });
  await expect(session.window.locator(STATUSBAR_ITEM, { hasText: 'Tour 1/6' })).toBeVisible();

  const position = await files.waitForJson(
    SESSIONS_SESSION_DEMO_POSITION_JSON,
    (value) => value.tourId === tour.id && value.step === 1,
  );
  expect(position).toMatchObject({
    tourId: tour.id,
    step: 1,
    total: 6,
    line: 1,
    endLine: 13,
    section: 'Types',
    title: RETRYPOLICY_AND_DEFAULTS,
  });
});

test('moves through sections with the keyboard, chips and buttons, then finishes', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO);
  const frame = await session.startTour(SESSION_DEMO, tour);
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(RETRYPOLICY_AND_DEFAULTS);

  await session.window
    .locator('.monaco-editor')
    .first()
    .click({ position: { x: 360, y: 260 } });
  await session.window.keyboard.press('Alt+]');

  await expect(frame.locator(CARD_STEP_H3)).toHaveText(WITHRETRY_LOOPS_WITH_BACKOFF);
  await expect(frame.locator('.eyebrow').first()).toContainText('Step 2 of 6');
  await expect(frame.locator('.eyebrow').first()).toContainText(RETRY_FLAKY_DOCUMENT_UPLOADS);
  await expect(frame.locator(SECTION_TAG_T)).toHaveText('Logic');
  await expect(frame.locator('.section-tag .count')).toHaveText('1 of 3');
  await expect(frame.locator('.section-summary')).toContainText('Failed uploads retry with growing waits');
  await expect(frame.locator(NAV_PRIMARY)).toHaveText('Next →');
  await files.waitForJson(SESSIONS_SESSION_DEMO_POSITION_JSON, (value) => value.tourId === tour.id && value.step === 2);

  await session.window.keyboard.press('Alt+[');
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(RETRYPOLICY_AND_DEFAULTS);

  await frame.locator(SECTION_CHIP, { hasText: 'Logic' }).click();
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(WITHRETRY_LOOPS_WITH_BACKOFF);

  await frame.locator(NAV_PRIMARY).click();
  await expect(frame.locator(CARD_STEP_H3)).toHaveText('uploadDocument opts in');

  await frame.locator('.nav .secondary').click();
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(WITHRETRY_LOOPS_WITH_BACKOFF);

  await frame.locator('.step-link').last().click();
  await expect(frame.locator(CARD_STEP_H3)).toHaveText('Client errors fail fast');
  await expect(frame.locator(NAV_PRIMARY)).toHaveText('Finish ✓');

  await frame.locator(NAV_PRIMARY).click();
  await expect(frame.locator('.empty h2')).toHaveText('No tour running');
  await expect(session.window.locator(STATUSBAR_ITEM, { hasText: 'Tour' })).toHaveCount(0);
  const ended = await files.waitForJson(
    SESSIONS_SESSION_DEMO_POSITION_JSON,
    (value) => value.tourId === tour.id && value.ended === true,
  );
  expect(ended).toMatchObject({ tourId: tour.id, ended: true });
  await expect.poll(() => session.notificationText(), { timeout: 15_000 }).toContain("That's the whole tour");
});

test('opens a diagram from the overview in a larger panel', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.startTour(
    SESSION_DEMO,
    demoTour(files.paths.workspace, SESSION_DEMO),
    MERMAID_BLOCK_RENDERED_SVG,
  );
  await frame.locator('.mermaid-view').first().click();

  const panel = await session.findFrame('#root .mermaid-view svg');
  await expect(panel.locator('.mermaid-view svg')).toBeVisible({ timeout: 30_000 });
  await expect(session.window.locator('.tab', { hasText: 'Braniac diagram' })).toBeVisible();
});
