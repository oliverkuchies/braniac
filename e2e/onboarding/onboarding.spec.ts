import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, PROFILE, test } from '../support/harness';

const ONBOARDING = '.onboarding';
const DATA_OB_STEP_0 = '[data-ob-step="0"]';
const DATA_OB_STEP_0_DATA_OB_NAV_1 = '[data-ob-step="0"] [data-ob-nav="1"]';
const DATA_OB_STEP_1_DATA_OB_NAV_2 = '[data-ob-step="1"] [data-ob-nav="2"]';
const DATA_OB_LEVEL_MID = '[data-ob-level="mid"]';
const DATA_OB_STEP_2 = '[data-ob-step="2"]';
const DATA_OB_ALL = '[data-ob-all]';
const TOPIC_SELECTED = '.topic.selected';
const DATA_OB_STEP_2_DATA_OB_NAV_3 = '[data-ob-step="2"] [data-ob-nav="3"]';
const DATA_OB_STEP_3 = '[data-ob-step="3"]';
const OB_QUIZ_CONTROLS = '.ob-quiz-controls';
const DATA_OB_QUIZ_TOGGLE_ENABLED = '[data-ob-quiz-toggle="enabled"]';
const DATA_OB_STEP_3_DATA_OB_NAV_4 = '[data-ob-step="3"] [data-ob-nav="4"]';
const TYPE_SYSTEMS = 'Type systems';
const ASYNC_CONCURRENCY = 'Async & concurrency';
const OB_QUIZ_SUMMARY = '.ob-quiz-summary';
const GETTING_FLUENT_IN_NESTJS = 'Getting fluent in NestJS';
const DATA_OB_SAVE = '[data-ob-save]';
const PROFILE_JSON = 'profile.json';
const INTERESTS = '.interests';
const BRAND_SETTINGS = '.brand-settings';
const DATA_OB_LEVEL_JUNIOR = '[data-ob-level="junior"]';
const DATA_OB_TOPIC_TESTING = '[data-ob-topic="testing"]';
const NO_TOUR_RUNNING = 'No tour running';
const DATA_OB_CANCEL = '[data-ob-cancel]';
const DATA_OB_TELEMETRY = '[data-ob-telemetry]';
const SETTINGS_JSON = 'settings.json';
const TELEMETRY_SETTING = 'braniac.telemetry.enabled';
const ARIA_PRESSED = 'aria-pressed';
const SAVED_NOTIFICATION = 'saved your topics of interest';

test('walks the first-run wizard and saves a profile the tours can use', async ({ files, launch }) => {
  files.installPlugin({ enabled: true });
  const session = await launch();
  await expect
    .poll(() => session.notificationText(), { timeout: 15_000 })
    .toContain('pick the topics you want to learn');
  const frame = await session.openGuide(ONBOARDING);

  await expect(frame.locator(DATA_OB_STEP_0)).toBeVisible();
  await expect(frame.locator('.plugin-state.ok.when-enabled')).toBeVisible();
  await expect(frame.locator('.plugin-state.warn.when-missing')).toBeHidden();

  await frame.locator(DATA_OB_STEP_0_DATA_OB_NAV_1).click();
  await expect(frame.locator('[data-ob-step="1"]')).toBeVisible();
  await expect(frame.locator(DATA_OB_STEP_1_DATA_OB_NAV_2)).toBeDisabled();
  await frame.locator(DATA_OB_LEVEL_MID).click();
  await expect(frame.locator(DATA_OB_STEP_1_DATA_OB_NAV_2)).toBeEnabled();
  await frame.locator(DATA_OB_STEP_1_DATA_OB_NAV_2).click();

  await expect(frame.locator(DATA_OB_STEP_2)).toBeVisible();
  await frame.locator(DATA_OB_ALL).click();
  await expect(frame.locator(TOPIC_SELECTED)).toHaveCount(12);
  await expect(frame.locator(DATA_OB_ALL)).toHaveText('Clear all');
  await frame.locator(DATA_OB_ALL).click();
  await expect(frame.locator(TOPIC_SELECTED)).toHaveCount(0);
  await expect(frame.locator(DATA_OB_ALL)).toHaveText('Select all');

  await frame.locator('[data-ob-topic="types"]').click();
  await frame.locator('[data-ob-topic="async"]').click();
  await frame.locator(DATA_OB_STEP_2_DATA_OB_NAV_3).click();

  await expect(frame.locator(DATA_OB_STEP_3)).toBeVisible();
  await expect(frame.locator(OB_QUIZ_CONTROLS)).toBeVisible();
  await frame.locator(DATA_OB_QUIZ_TOGGLE_ENABLED).click();
  await expect(frame.locator(OB_QUIZ_CONTROLS)).toBeHidden();
  await frame.locator(DATA_OB_QUIZ_TOGGLE_ENABLED).click();
  await expect(frame.locator(OB_QUIZ_CONTROLS)).toBeVisible();
  await frame.locator('[data-ob-quiz-count="5"]').click();
  await frame.locator(DATA_OB_STEP_3_DATA_OB_NAV_4).click();

  await expect(frame.locator('[data-ob-step="4"]')).toBeVisible();
  await expect(frame.locator('.ob-level')).toHaveText('Mid-level');
  await expect(frame.locator('.ob-topics .interest-chip')).toHaveText([TYPE_SYSTEMS, ASYNC_CONCURRENCY]);
  await expect(frame.locator(OB_QUIZ_SUMMARY)).toContainText('Quiz: 5 questions after each tour.');
  await frame.locator('.ob-focus').fill(GETTING_FLUENT_IN_NESTJS);
  await frame.locator(DATA_OB_SAVE).click();

  const profile = await files.waitForJson(PROFILE_JSON, (value) => value.level === 'mid');
  expect(profile).toMatchObject({
    version: 1,
    level: 'mid',
    goals: [
      { id: 'types', label: TYPE_SYSTEMS },
      { id: 'async', label: ASYNC_CONCURRENCY },
    ],
    focus: GETTING_FLUENT_IN_NESTJS,
    quiz: { enabled: true, questions: 5 },
  });
  expect(typeof profile.updatedAt).toBe('number');

  await expect(frame.locator(ONBOARDING)).toHaveCount(0);
  await expect(frame.locator(INTERESTS)).toHaveCount(0);
  await expect(frame.locator(BRAND_SETTINGS)).toBeVisible();
  await expect.poll(() => session.notificationText()).toContain(SAVED_NOTIFICATION);
});

test('toggles the onboarding telemetry opt-in and saves it to settings', async ({ files, launch }) => {
  const session = await launch();
  const frame = await session.openGuide(ONBOARDING);

  await frame.locator(DATA_OB_STEP_0_DATA_OB_NAV_1).click();
  await frame.locator(DATA_OB_LEVEL_JUNIOR).click();
  await frame.locator(DATA_OB_STEP_1_DATA_OB_NAV_2).click();
  await frame.locator(DATA_OB_TOPIC_TESTING).click();
  await frame.locator(DATA_OB_STEP_2_DATA_OB_NAV_3).click();
  await frame.locator(DATA_OB_STEP_3_DATA_OB_NAV_4).click();

  const telemetry = frame.locator(DATA_OB_TELEMETRY);
  await expect(telemetry).toBeVisible();
  await expect(telemetry).toHaveAttribute(ARIA_PRESSED, 'false');
  await telemetry.click();
  await expect(telemetry).toHaveClass(/selected/);
  await expect(telemetry).toHaveAttribute(ARIA_PRESSED, 'true');
  await telemetry.click();
  await expect(telemetry).not.toHaveClass(/selected/);
  await expect(telemetry).toHaveAttribute(ARIA_PRESSED, 'false');
  await telemetry.click();
  await expect(telemetry).toHaveAttribute(ARIA_PRESSED, 'true');
  await frame.locator(DATA_OB_SAVE).click();

  await files.waitForJson(PROFILE_JSON, (value) => value.level === 'junior');
  const settingsFile = join(files.paths.userData, 'User', SETTINGS_JSON);
  const telemetrySetting = () => {
    try {
      return JSON.parse(readFileSync(settingsFile, 'utf8'))[TELEMETRY_SETTING];
    } catch {
      return undefined;
    }
  };
  await expect.poll(telemetrySetting).toBe(true);

  await expect(frame.locator(ONBOARDING)).toHaveCount(0);
  await frame.locator(BRAND_SETTINGS).click();
  await expect(frame.locator(ONBOARDING)).toHaveAttribute('data-step', '1');
  await frame.locator(DATA_OB_STEP_1_DATA_OB_NAV_2).click();
  await frame.locator(DATA_OB_STEP_2_DATA_OB_NAV_3).click();
  await frame.locator(DATA_OB_STEP_3_DATA_OB_NAV_4).click();
  await expect(frame.locator(DATA_OB_TELEMETRY)).toHaveCount(0);
  await session.clearNotifications();
  await frame.locator(DATA_OB_SAVE).click();
  await expect.poll(() => session.notificationText()).toContain(SAVED_NOTIFICATION);
  expect(telemetrySetting()).toBe(true);
});

test('saves a profile with the quiz turned off', async ({ files, launch }) => {
  const session = await launch();
  const frame = await session.openGuide(ONBOARDING);

  await frame.locator(DATA_OB_STEP_0_DATA_OB_NAV_1).click();
  await frame.locator(DATA_OB_LEVEL_JUNIOR).click();
  await frame.locator(DATA_OB_STEP_1_DATA_OB_NAV_2).click();
  await frame.locator(DATA_OB_TOPIC_TESTING).click();
  await frame.locator(DATA_OB_STEP_2_DATA_OB_NAV_3).click();
  await frame.locator(DATA_OB_QUIZ_TOGGLE_ENABLED).click();
  await expect(frame.locator(OB_QUIZ_CONTROLS)).toBeHidden();
  await frame.locator(DATA_OB_STEP_3_DATA_OB_NAV_4).click();

  await expect(frame.locator(OB_QUIZ_SUMMARY)).toHaveText('Quiz: off. Tours end without a quiz.');
  await frame.locator(DATA_OB_SAVE).click();

  const profile = await files.waitForJson(PROFILE_JSON, (value) => value.level === 'junior');
  expect(profile.quiz).toEqual({ enabled: false, questions: 3 });
});

test('shows the missing plugin on the first step and a coming-soon Install button', async ({ launch }) => {
  const session = await launch();
  const frame = await session.openGuide(ONBOARDING);

  await expect(frame.locator('[data-ob-step="0"] .plugin-state.warn.when-missing')).toBeVisible();
  await expect(frame.locator(DATA_OB_STEP_0)).toContainText('Braniac plugin is not installed in Claude Code');
  await frame.locator('[data-ob-step="0"] [data-action="installPlugin"]').click();
  await expect.poll(() => session.notificationText(), { timeout: 15_000 }).toContain('coming soon');
});

test('refuses to save when no level, topic or goal was picked', async ({ files, launch }) => {
  const session = await launch();
  const frame = await session.openGuide(ONBOARDING);

  await frame.locator(DATA_OB_STEP_0_DATA_OB_NAV_1).click();
  await expect(frame.locator(DATA_OB_STEP_1_DATA_OB_NAV_2)).toBeDisabled();
  await frame.locator(DATA_OB_LEVEL_JUNIOR).click();
  await frame.locator(DATA_OB_STEP_1_DATA_OB_NAV_2).click();
  await frame.locator(DATA_OB_STEP_2_DATA_OB_NAV_3).click();
  await frame.locator(DATA_OB_STEP_3_DATA_OB_NAV_4).click();
  await frame.locator(DATA_OB_SAVE).click();

  await expect(frame.locator('.ob-error')).toBeVisible();
  await expect(frame.locator('.ob-error')).toContainText('Pick at least one topic or describe what you want to learn');
  expect(files.exists(PROFILE_JSON)).toBe(false);
});

test('skips onboarding and remembers the dismissal across a reload', async ({ files, launch }) => {
  const session = await launch();
  const frame = await session.openGuide(ONBOARDING);
  await frame.locator('[data-ob-step="0"] [data-ob-skip]').click();

  await expect(frame.locator(ONBOARDING)).toHaveCount(0);
  await expect(frame.locator('.empty h2')).toHaveText(NO_TOUR_RUNNING);
  await expect(frame.locator(INTERESTS)).toHaveCount(0);
  await expect(frame.locator(BRAND_SETTINGS)).toBeVisible();
  expect(files.exists(PROFILE_JSON)).toBe(false);

  await session.close();
  const second = await launch();
  const home = await second.openGuide('#content');
  await expect(home.locator(ONBOARDING)).toHaveCount(0);
  await expect(home.locator('.empty h2')).toHaveText(NO_TOUR_RUNNING);
  await expect(home.locator(INTERESTS)).toHaveCount(0);
  await expect(home.locator(BRAND_SETTINGS)).toBeVisible();
});

test('opens the editor prefilled, can cancel, and saves edits', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.openGuide('.empty');

  await frame.locator(BRAND_SETTINGS).click();
  await expect(frame.locator(ONBOARDING)).toHaveAttribute('data-step', '1');
  await expect(frame.locator(DATA_OB_STEP_0)).toHaveCount(0);
  await expect(frame.locator('[data-ob-skip]')).toHaveCount(0);
  await expect(frame.locator(DATA_OB_CANCEL)).toBeVisible();
  await expect(frame.locator(DATA_OB_LEVEL_MID)).toHaveClass(/selected/);
  await expect(frame.locator(TOPIC_SELECTED)).toHaveCount(4);
  await expect(frame.locator('.ob-focus')).toHaveValue(PROFILE.focus!);

  await frame.locator(DATA_OB_CANCEL).click();
  await expect(frame.locator(ONBOARDING)).toHaveCount(0);
  await expect(frame.locator(BRAND_SETTINGS)).toBeVisible();

  await session.runCommand('Braniac: Edit Topics of Interest');
  await expect(frame.locator(ONBOARDING)).toHaveAttribute('data-step', '1');
  await frame.locator('[data-ob-level="senior"]').click();
  await frame.locator(DATA_OB_STEP_1_DATA_OB_NAV_2).click();
  await expect(frame.locator(DATA_OB_STEP_2)).toBeVisible();
  await frame.locator(DATA_OB_TOPIC_TESTING).click();
  await frame.locator('[data-ob-topic="errors"]').click();
  await frame.locator(DATA_OB_STEP_2_DATA_OB_NAV_3).click();
  await expect(frame.locator(DATA_OB_STEP_3)).toBeVisible();
  await frame.locator(DATA_OB_STEP_3_DATA_OB_NAV_4).click();
  await frame.locator(DATA_OB_SAVE).click();

  const profile = await files.waitForJson(PROFILE_JSON, (value) => value.level === 'senior');
  expect(profile.goals).toEqual([
    { id: 'types', label: TYPE_SYSTEMS },
    { id: 'async', label: ASYNC_CONCURRENCY },
  ]);
  expect(profile.focus).toBe(PROFILE.focus);
  expect(profile.quiz).toEqual({ enabled: true, questions: 3 });
  await expect(frame.locator(ONBOARDING)).toHaveCount(0);
  await expect(frame.locator(INTERESTS)).toHaveCount(0);
});
