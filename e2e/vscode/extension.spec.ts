import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { demoTour, expect, test } from '../support/harness';

const ONBOARDING = '.onboarding';
const DATA_OB_STEP_0 = '[data-ob-step="0"]';
const DATA_OB_STEP_0_NAV_1 = '[data-ob-step="0"] [data-ob-nav="1"]';
const DATA_OB_STEP_1_NAV_2 = '[data-ob-step="1"] [data-ob-nav="2"]';
const DATA_OB_STEP_2_NAV_3 = '[data-ob-step="2"] [data-ob-nav="3"]';
const DATA_OB_STEP_3_NAV_4 = '[data-ob-step="3"] [data-ob-nav="4"]';
const DATA_OB_SAVE = '[data-ob-save]';
const DATA_OB_TELEMETRY = '[data-ob-telemetry]';
const BRAND_SETTINGS = '.brand-settings';
const BODY = 'body';
const DATA_PLUGIN = 'data-plugin';
const QUICK_INPUT_LIST = '.quick-input-list';
const PLUGIN_WARNING = '.plugin-warning';
const PROFILE_JSON = 'profile.json';
const SETTINGS_JSON = 'settings.json';
const TELEMETRY_SETTING = 'braniac.telemetry.enabled';
const SESSION_DEMO = 'session-demo';
const CARD_STEP_H3 = '.card.step h3';
const RETRYPOLICY_AND_DEFAULTS = 'RetryPolicy and defaults';
const WITHRETRY_LOOPS_WITH_BACKOFF = 'withRetry loops with backoff';
const PENDINGUPLOADS_SKIPS_DONE_FILES = 'pendingUploads skips done files';
const CODELENS_DECORATION = '.codelens-decoration';
const STATUS_BAR_ITEM = '.statusbar-item';
const NEXT_LOGIC = 'Next: Logic';
const SESSIONS_SESSION_DEMO_POSITION_JSON = 'sessions/session-demo/position.json';
const SESSIONS_SESSION_DEMO_QUESTION_JSON = 'sessions/session-demo/question.json';
const ASK_QUESTION = 'Why is checksum used?';
const WINDOW_CORNER = { x: 1400, y: 820 };
const SESSION_PAST = 'session-past';
const PAST_TOUR_ID = 'tour-past';
const PAST_TOUR_TITLE = 'Retry flaky uploads';
const PAST_SESSION_TITLE = 'Uploads fail on flaky hotel wifi';
const UPLOADS_SERVICE = 'uploads-service';

test('onboards from the first-run offer and saves the profile and telemetry choice', async ({ files, launch }) => {
  files.installPlugin({ enabled: true });
  const session = await launch();
  await expect
    .poll(() => session.notificationText(), { timeout: 15_000 })
    .toContain('pick the topics you want to learn');
  const frame = await session.openGuide(ONBOARDING);

  await expect(frame.locator(DATA_OB_STEP_0)).toBeVisible();
  await expect(frame.locator('.plugin-state.ok.when-enabled')).toBeVisible();
  await frame.locator(DATA_OB_STEP_0_NAV_1).click();
  await frame.locator('[data-ob-level="mid"]').click();
  await frame.locator(DATA_OB_STEP_1_NAV_2).click();
  await frame.locator('[data-ob-topic="types"]').click();
  await frame.locator(DATA_OB_STEP_2_NAV_3).click();
  await frame.locator(DATA_OB_STEP_3_NAV_4).click();
  await frame.locator(DATA_OB_TELEMETRY).click();
  await frame.locator(DATA_OB_SAVE).click();

  const profile = await files.waitForJson(PROFILE_JSON, (value) => value.level === 'mid');
  expect(profile.goals).toEqual([{ id: 'types', label: 'Type systems' }]);
  const settingsFile = join(files.paths.userData, 'User', SETTINGS_JSON);
  await expect
    .poll(() => {
      try {
        return JSON.parse(readFileSync(settingsFile, 'utf8'))[TELEMETRY_SETTING];
      } catch {
        return undefined;
      }
    })
    .toBe(true);
  await expect(frame.locator(ONBOARDING)).toHaveCount(0);
  await expect(frame.locator(BRAND_SETTINGS)).toBeVisible();
  await expect.poll(() => session.notificationText()).toContain('saved your topics of interest');
});

test('picks up a tour, annotates the editor and drives it through VS Code', async ({ files, launch }) => {
  files.writeProfile();
  files.installPlugin({ enabled: true });
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO);
  const frame = await session.startTour(SESSION_DEMO, tour);

  await expect(frame.locator(CARD_STEP_H3)).toHaveText(RETRYPOLICY_AND_DEFAULTS);
  await expect(frame.locator('.eyebrow').first()).toContainText('Step 1 of 6');
  await expect(frame.locator('.mermaid-block.rendered svg')).toBeVisible({ timeout: 30_000 });
  await expect(session.window.locator('.tab', { hasText: 'retry.ts' }).first()).toBeVisible({ timeout: 30_000 });
  const lens = session.window.locator(CODELENS_DECORATION);
  await expect(lens).toContainText('Types · Step 1/6');
  await expect(lens).toContainText(NEXT_LOGIC);
  await expect(session.window.locator(STATUS_BAR_ITEM, { hasText: 'Tour 1/6' })).toBeVisible();

  const highlighted = () =>
    session.window.locator('.view-overlays .cdr').evaluateAll(
      (elements) =>
        elements.filter((element) => {
          const style = getComputedStyle(element);
          return style.borderLeftWidth === '3px' && style.backgroundColor === 'rgba(250, 204, 21, 0.1)';
        }).length,
    );
  await expect.poll(highlighted, { timeout: 20_000 }).toBeGreaterThanOrEqual(13);

  await session.window.locator('.view-line').first().hover();
  const hover = session.window.locator('.monaco-hover').filter({ hasText: 'Step 1/6' });
  await expect(hover).toBeVisible();
  await expect(hover).toContainText(RETRYPOLICY_AND_DEFAULTS);
  await expect(hover).toContainText('Open the guide');

  await lens.locator('a', { hasText: NEXT_LOGIC }).click();
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(WITHRETRY_LOOPS_WITH_BACKOFF);
  await files.waitForJson(SESSIONS_SESSION_DEMO_POSITION_JSON, (value) => value.tourId === tour.id && value.step === 2);

  await session.runCommand('Braniac: Go to Tour Step');
  await expect(session.window.locator(QUICK_INPUT_LIST)).toContainText('Logic');
  await expect(session.window.locator(QUICK_INPUT_LIST)).toContainText(PENDINGUPLOADS_SKIPS_DONE_FILES);
  await session.pick('pendingUploads');
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(PENDINGUPLOADS_SKIPS_DONE_FILES);

  await session.runCommand('Braniac: Ask Braniac a Question');
  await expect(session.window.locator('.quick-input-widget')).toContainText('Ask Braniac about pending.ts, lines 3–6');
  const input = await session.quickInput();
  await input.fill(ASK_QUESTION);
  await session.window.keyboard.press('Enter');
  const question = await files.waitForJson(
    SESSIONS_SESSION_DEMO_QUESTION_JSON,
    (value) => value.question === ASK_QUESTION,
  );
  expect(question).toMatchObject({
    tourId: tour.id,
    step: 4,
    total: 6,
    stepTitle: PENDINGUPLOADS_SKIPS_DONE_FILES,
  });
  await expect(frame.locator('.qa .question')).toHaveText(ASK_QUESTION);

  await session.window.mouse.move(WINDOW_CORNER.x, WINDOW_CORNER.y);
  await lens.locator('a', { hasText: 'End tour' }).click();
  await expect(frame.locator('.empty h2')).toHaveText('No tour running');
  await expect.poll(highlighted).toBe(0);
  await files.waitForJson(
    SESSIONS_SESSION_DEMO_POSITION_JSON,
    (value) => value.tourId === tour.id && value.ended === true,
  );
});

test('reflects plugin status and replays a past tour from the command palette', async ({ files, launch }) => {
  files.writeProfile();
  const past = demoTour(files.paths.workspace, SESSION_PAST, {
    id: PAST_TOUR_ID,
    title: PAST_TOUR_TITLE,
    createdAt: Date.now(),
  });
  files.writeHistoryTour(SESSION_PAST, past);
  files.writeSession(SESSION_PAST, {
    sessionId: SESSION_PAST,
    cwd: files.paths.workspace,
    title: PAST_SESSION_TITLE,
    startedAt: past.createdAt - 60_000,
    updatedAt: past.createdAt,
  });
  const session = await launch();
  const frame = await session.openGuide('.empty');

  await expect(frame.locator(BODY)).toHaveAttribute(DATA_PLUGIN, 'missing');
  await expect(frame.locator(PLUGIN_WARNING)).toContainText('Braniac plugin is not installed in Claude Code');
  const badge = session.window.locator('.activitybar .badge[aria-label*="Braniac"]');
  await expect(badge).toHaveText('1');
  await expect(badge).toHaveAttribute('aria-label', /not installed/);
  files.installPlugin({ enabled: true });
  await expect(frame.locator(BODY)).toHaveAttribute(DATA_PLUGIN, 'enabled', { timeout: 15_000 });
  await expect(frame.locator(PLUGIN_WARNING)).toBeHidden();
  await expect(badge).toBeHidden();

  await session.runCommand('Braniac: Past Tours in This Project');
  const list = session.window.locator(QUICK_INPUT_LIST);
  await expect(list).toContainText(`${PAST_SESSION_TITLE} · ${UPLOADS_SERVICE}`);
  await expect(list).toContainText(PAST_TOUR_TITLE);
  await session.pick(PAST_TOUR_TITLE);
  await expect(frame.locator('.badge')).toContainText('Replay');
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(RETRYPOLICY_AND_DEFAULTS);
});
