import { expect, test } from '../support/harness';

const DATA_PLUGIN = 'data-plugin';
const PLUGIN_STATE_WARN_WHEN_MISSING = '.plugin-state.warn.when-missing';
const ACTIVITYBAR_BADGE_ARIA_LABEL_BRANIAC = '.activitybar .badge[aria-label*="Braniac"]';
const ARIA_LABEL = 'aria-label';
const PLUGIN_COVER = '.plugin-cover';
const CLAUDE_SETTINGS_LOCAL_JSON = '.claude/settings.local.json';

test('warns when the plugin is missing and clears the warning once it is installed', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.openGuide('.empty');

  await expect(frame.locator('body')).toHaveAttribute(DATA_PLUGIN, 'missing');
  await expect(frame.locator(PLUGIN_STATE_WARN_WHEN_MISSING)).toBeVisible();
  await expect(frame.locator('.plugin-warning')).toContainText('Braniac plugin is not installed in Claude Code');
  const badge = session.window.locator(ACTIVITYBAR_BADGE_ARIA_LABEL_BRANIAC);
  await expect(badge).toHaveText('1');
  await expect(badge).toHaveAttribute(ARIA_LABEL, /not installed/);

  files.installPlugin({ enabled: true });
  await expect(frame.locator('body')).toHaveAttribute(DATA_PLUGIN, 'enabled', { timeout: 15_000 });
  await expect(frame.locator(PLUGIN_STATE_WARN_WHEN_MISSING)).toBeHidden();
  await expect(badge).toBeHidden();
});

test('hides the guide behind a cover while the plugin is turned off', async ({ files, launch }) => {
  files.writeProfile();
  files.installPlugin({ enabled: false });
  const session = await launch();
  const frame = await session.openGuide('#content');

  await expect(frame.locator('body')).toHaveAttribute(DATA_PLUGIN, 'disabled');
  await expect(frame.locator(PLUGIN_COVER)).toBeVisible();
  await expect(frame.locator(PLUGIN_COVER)).toContainText('Braniac plugin is turned off');
  await expect(frame.locator('.plugin-cover code')).toHaveText('/plugin enable braniac@braniac');
  await expect(frame.locator('#content')).toBeHidden();
  const badge = session.window.locator(ACTIVITYBAR_BADGE_ARIA_LABEL_BRANIAC);
  await expect(badge).toHaveText('1');
  await expect(badge).toHaveAttribute(ARIA_LABEL, /turned off/);

  files.setPluginEnabled(true);
  await expect(frame.locator('body')).toHaveAttribute(DATA_PLUGIN, 'enabled', { timeout: 15_000 });
  await expect(frame.locator(PLUGIN_COVER)).toBeHidden();
  await expect(frame.locator('#content')).toBeVisible();
  await expect(frame.locator('.empty h2')).toHaveText('No tour running');
  await expect(badge).toBeHidden();
});

test('treats a project-scoped install as installed only for that folder', async ({ files, launch }) => {
  files.writeProfile();
  files.installPlugin({ scope: 'project', projectPath: '/Users/dev/code/other-service' });
  const session = await launch();
  const frame = await session.openGuide('.empty');

  await expect(frame.locator('body')).toHaveAttribute(DATA_PLUGIN, 'missing');

  files.installPlugin({ scope: 'project', projectPath: files.paths.workspace });
  await expect(frame.locator('body')).toHaveAttribute(DATA_PLUGIN, 'enabled', { timeout: 15_000 });

  files.writeWorkspace(CLAUDE_SETTINGS_LOCAL_JSON, JSON.stringify({ enabledPlugins: { 'braniac@braniac': false } }));
  await expect(frame.locator('body')).toHaveAttribute(DATA_PLUGIN, 'disabled', { timeout: 15_000 });
  await expect(frame.locator(PLUGIN_COVER)).toBeVisible();

  files.writeWorkspace(CLAUDE_SETTINGS_LOCAL_JSON, JSON.stringify({ enabledPlugins: { 'braniac@braniac': true } }));
  await expect(frame.locator('body')).toHaveAttribute(DATA_PLUGIN, 'enabled', { timeout: 15_000 });
  await expect(frame.locator(PLUGIN_COVER)).toBeHidden();
});
