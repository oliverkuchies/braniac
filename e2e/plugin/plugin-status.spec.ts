import { expect, test } from '../support/harness';

test('warns when the plugin is missing and clears the warning once it is installed', async ({
  files,
  launch,
}) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.openGuide('.empty');

  await expect(frame.locator('body')).toHaveAttribute('data-plugin', 'missing');
  await expect(frame.locator('.plugin-state.warn.when-missing')).toBeVisible();
  await expect(frame.locator('.plugin-warning')).toContainText('Braniac plugin is not installed in Claude Code');
  const badge = session.window.locator('.activitybar .badge[aria-label*="Braniac"]');
  await expect(badge).toHaveText('1');
  await expect(badge).toHaveAttribute('aria-label', /not installed/);

  files.installPlugin({ enabled: true });
  await expect(frame.locator('body')).toHaveAttribute('data-plugin', 'enabled', { timeout: 15_000 });
  await expect(frame.locator('.plugin-state.warn.when-missing')).toBeHidden();
  await expect(badge).toBeHidden();
});

test('hides the guide behind a cover while the plugin is turned off', async ({ files, launch }) => {
  files.writeProfile();
  files.installPlugin({ enabled: false });
  const session = await launch();
  const frame = await session.openGuide('#content');

  await expect(frame.locator('body')).toHaveAttribute('data-plugin', 'disabled');
  await expect(frame.locator('.plugin-cover')).toBeVisible();
  await expect(frame.locator('.plugin-cover')).toContainText('Braniac plugin is turned off');
  await expect(frame.locator('.plugin-cover code')).toHaveText('/plugin enable braniac@braniac');
  await expect(frame.locator('#content')).toBeHidden();
  const badge = session.window.locator('.activitybar .badge[aria-label*="Braniac"]');
  await expect(badge).toHaveText('1');
  await expect(badge).toHaveAttribute('aria-label', /turned off/);

  files.setPluginEnabled(true);
  await expect(frame.locator('body')).toHaveAttribute('data-plugin', 'enabled', { timeout: 15_000 });
  await expect(frame.locator('.plugin-cover')).toBeHidden();
  await expect(frame.locator('#content')).toBeVisible();
  await expect(frame.locator('.empty h2')).toHaveText('No tour running');
  await expect(badge).toBeHidden();
});

test('treats a project-scoped install as installed only for that folder', async ({ files, launch }) => {
  files.writeProfile();
  files.installPlugin({ scope: 'project', projectPath: '/Users/dev/code/other-service' });
  const session = await launch();
  const frame = await session.openGuide('.empty');

  await expect(frame.locator('body')).toHaveAttribute('data-plugin', 'missing');

  files.installPlugin({ scope: 'project', projectPath: files.paths.workspace });
  await expect(frame.locator('body')).toHaveAttribute('data-plugin', 'enabled', { timeout: 15_000 });

  files.writeWorkspace(
    '.claude/settings.local.json',
    JSON.stringify({ enabledPlugins: { 'braniac@braniac': false } }),
  );
  await expect(frame.locator('body')).toHaveAttribute('data-plugin', 'disabled', { timeout: 15_000 });
  await expect(frame.locator('.plugin-cover')).toBeVisible();

  files.writeWorkspace(
    '.claude/settings.local.json',
    JSON.stringify({ enabledPlugins: { 'braniac@braniac': true } }),
  );
  await expect(frame.locator('body')).toHaveAttribute('data-plugin', 'enabled', { timeout: 15_000 });
  await expect(frame.locator('.plugin-cover')).toBeHidden();
});
