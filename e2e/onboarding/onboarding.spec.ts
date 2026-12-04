import { PROFILE, expect, test } from '../support/harness';

test('walks the first-run wizard and saves a profile the tours can use', async ({ files, launch }) => {
  files.installPlugin({ enabled: true });
  const session = await launch();
  await expect
    .poll(() => session.notificationText(), { timeout: 15_000 })
    .toContain('pick the topics you want to learn');
  const frame = await session.openGuide('.onboarding');

  await expect(frame.locator('[data-ob-step="0"]')).toBeVisible();
  await expect(frame.locator('.plugin-state.ok.when-enabled')).toBeVisible();
  await expect(frame.locator('.plugin-state.warn.when-missing')).toBeHidden();

  await frame.locator('[data-ob-step="0"] [data-ob-nav="1"]').click();
  await expect(frame.locator('[data-ob-step="1"]')).toBeVisible();
  await expect(frame.locator('[data-ob-step="1"] [data-ob-nav="2"]')).toBeDisabled();
  await frame.locator('[data-ob-level="mid"]').click();
  await expect(frame.locator('[data-ob-step="1"] [data-ob-nav="2"]')).toBeEnabled();
  await frame.locator('[data-ob-step="1"] [data-ob-nav="2"]').click();

  await expect(frame.locator('[data-ob-step="2"]')).toBeVisible();
  await frame.locator('[data-ob-all]').click();
  await expect(frame.locator('.topic.selected')).toHaveCount(12);
  await expect(frame.locator('[data-ob-all]')).toHaveText('Clear all');
  await frame.locator('[data-ob-all]').click();
  await expect(frame.locator('.topic.selected')).toHaveCount(0);
  await expect(frame.locator('[data-ob-all]')).toHaveText('Select all');

  await frame.locator('[data-ob-topic="types"]').click();
  await frame.locator('[data-ob-topic="async"]').click();
  await frame.locator('[data-ob-step="2"] [data-ob-nav="3"]').click();

  await expect(frame.locator('[data-ob-step="3"]')).toBeVisible();
  await expect(frame.locator('.ob-quiz-controls')).toBeVisible();
  await frame.locator('[data-ob-quiz-toggle="enabled"]').click();
  await expect(frame.locator('.ob-quiz-controls')).toBeHidden();
  await frame.locator('[data-ob-quiz-toggle="enabled"]').click();
  await expect(frame.locator('.ob-quiz-controls')).toBeVisible();
  await frame.locator('[data-ob-quiz-count="5"]').click();
  await frame.locator('[data-ob-step="3"] [data-ob-nav="4"]').click();

  await expect(frame.locator('[data-ob-step="4"]')).toBeVisible();
  await expect(frame.locator('.ob-level')).toHaveText('Mid-level');
  await expect(frame.locator('.ob-topics .interest-chip')).toHaveText(['Type systems', 'Async & concurrency']);
  await expect(frame.locator('.ob-quiz-summary')).toContainText('Quiz: 5 questions after each tour.');
  await frame.locator('.ob-focus').fill('Getting fluent in NestJS');
  await frame.locator('[data-ob-save]').click();

  const profile = await files.waitForJson('profile.json', (value) => value.level === 'mid');
  expect(profile).toMatchObject({
    version: 1,
    level: 'mid',
    goals: [
      { id: 'types', label: 'Type systems' },
      { id: 'async', label: 'Async & concurrency' },
    ],
    focus: 'Getting fluent in NestJS',
    quiz: { enabled: true, questions: 5 },
  });
  expect(typeof profile.updatedAt).toBe('number');

  await expect(frame.locator('.onboarding')).toHaveCount(0);
  await expect(frame.locator('.interests .level-pill')).toHaveText('Mid-level');
  await expect(frame.locator('.interests .interest-chip')).toHaveText(['Type systems', 'Async & concurrency']);
  await expect(frame.locator('.interests .focus')).toHaveText('Getting fluent in NestJS');
  await expect.poll(() => session.notificationText()).toContain('saved your topics of interest');
});

test('saves a profile with the quiz turned off', async ({ files, launch }) => {
  const session = await launch();
  const frame = await session.openGuide('.onboarding');

  await frame.locator('[data-ob-step="0"] [data-ob-nav="1"]').click();
  await frame.locator('[data-ob-level="junior"]').click();
  await frame.locator('[data-ob-step="1"] [data-ob-nav="2"]').click();
  await frame.locator('[data-ob-topic="testing"]').click();
  await frame.locator('[data-ob-step="2"] [data-ob-nav="3"]').click();
  await frame.locator('[data-ob-quiz-toggle="enabled"]').click();
  await expect(frame.locator('.ob-quiz-controls')).toBeHidden();
  await frame.locator('[data-ob-step="3"] [data-ob-nav="4"]').click();

  await expect(frame.locator('.ob-quiz-summary')).toHaveText('Quiz: off. Tours end without a quiz.');
  await frame.locator('[data-ob-save]').click();

  const profile = await files.waitForJson('profile.json', (value) => value.level === 'junior');
  expect(profile.quiz).toEqual({ enabled: false, questions: 3 });
});

test('shows the missing plugin on the first step and a coming-soon Install button', async ({
  files,
  launch,
}) => {
  const session = await launch();
  const frame = await session.openGuide('.onboarding');

  await expect(frame.locator('[data-ob-step="0"] .plugin-state.warn.when-missing')).toBeVisible();
  await expect(frame.locator('[data-ob-step="0"]')).toContainText('Braniac plugin is not installed in Claude Code');
  await frame.locator('[data-ob-step="0"] [data-action="installPlugin"]').click();
  await expect.poll(() => session.notificationText(), { timeout: 15_000 }).toContain('coming soon');
});

test('refuses to save when no level, topic or goal was picked', async ({ files, launch }) => {
  const session = await launch();
  const frame = await session.openGuide('.onboarding');

  await frame.locator('[data-ob-step="0"] [data-ob-nav="1"]').click();
  await expect(frame.locator('[data-ob-step="1"] [data-ob-nav="2"]')).toBeDisabled();
  await frame.locator('[data-ob-level="junior"]').click();
  await frame.locator('[data-ob-step="1"] [data-ob-nav="2"]').click();
  await frame.locator('[data-ob-step="2"] [data-ob-nav="3"]').click();
  await frame.locator('[data-ob-step="3"] [data-ob-nav="4"]').click();
  await frame.locator('[data-ob-save]').click();

  await expect(frame.locator('.ob-error')).toBeVisible();
  await expect(frame.locator('.ob-error')).toContainText('Pick at least one topic or describe what you want to learn');
  expect(files.exists('profile.json')).toBe(false);
});

test('skips onboarding and remembers the dismissal across a reload', async ({ files, launch }) => {
  const session = await launch();
  const frame = await session.openGuide('.onboarding');
  await frame.locator('[data-ob-step="0"] [data-ob-skip]').click();

  await expect(frame.locator('.onboarding')).toHaveCount(0);
  await expect(frame.locator('.interests.card.setup')).toBeVisible();
  await expect(frame.locator('.interests.card.setup')).toContainText('Learn while you build');
  await expect(frame.locator('[data-action="editProfile"]')).toHaveText('Choose topics');
  expect(files.exists('profile.json')).toBe(false);

  await session.close();
  const second = await launch();
  const home = await second.openGuide('#content');
  await expect(home.locator('.onboarding')).toHaveCount(0);
  await expect(home.locator('.empty h2')).toHaveText('No tour running');
  await expect(home.locator('.interests.card.setup')).toBeVisible();
});

test('opens the editor prefilled, can cancel, and saves edits', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.openGuide('.empty');

  await frame.locator('.interests [data-action="editProfile"]').click();
  await expect(frame.locator('.onboarding')).toHaveAttribute('data-step', '1');
  await expect(frame.locator('[data-ob-step="0"]')).toHaveCount(0);
  await expect(frame.locator('[data-ob-skip]')).toHaveCount(0);
  await expect(frame.locator('[data-ob-cancel]')).toBeVisible();
  await expect(frame.locator('[data-ob-level="mid"]')).toHaveClass(/selected/);
  await expect(frame.locator('.topic.selected')).toHaveCount(4);
  await expect(frame.locator('.ob-focus')).toHaveValue(PROFILE.focus!);

  await frame.locator('[data-ob-cancel]').click();
  await expect(frame.locator('.interests .level-pill')).toHaveText('Mid-level');

  await session.runCommand('Braniac: Edit Topics of Interest');
  await expect(frame.locator('.onboarding')).toHaveAttribute('data-step', '1');
  await frame.locator('[data-ob-level="senior"]').click();
  await frame.locator('[data-ob-step="1"] [data-ob-nav="2"]').click();
  await expect(frame.locator('[data-ob-step="2"]')).toBeVisible();
  await frame.locator('[data-ob-topic="testing"]').click();
  await frame.locator('[data-ob-topic="errors"]').click();
  await frame.locator('[data-ob-step="2"] [data-ob-nav="3"]').click();
  await expect(frame.locator('[data-ob-step="3"]')).toBeVisible();
  await frame.locator('[data-ob-step="3"] [data-ob-nav="4"]').click();
  await frame.locator('[data-ob-save]').click();

  const profile = await files.waitForJson('profile.json', (value) => value.level === 'senior');
  expect(profile.goals).toEqual([
    { id: 'types', label: 'Type systems' },
    { id: 'async', label: 'Async & concurrency' },
  ]);
  expect(profile.focus).toBe(PROFILE.focus);
  expect(profile.quiz).toEqual({ enabled: true, questions: 3 });
  await expect(frame.locator('.interests .level-pill')).toHaveText('Senior');
  await expect(frame.locator('.interests .interest-chip')).toHaveCount(2);
});
