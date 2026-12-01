import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron } from 'playwright';

const repo = resolve(import.meta.dirname, '../..');
const outDir = resolve(process.argv[2] ?? join(repo, 'site/assets/store/vscode'));
const only = process.argv[3]?.split(',');
const appPath = process.env.VSCODE_APP ?? '/Applications/Visual Studio Code.app';
const executablePath = join(appPath, 'Contents/MacOS/Code');
const cliPath = join(appPath, 'Contents/Resources/app/bin/code');
const WORKSPACE_NAME = 'uploads-service';
const WINDOW = { width: 1440, height: 900 };
const SIDEBAR_WIDTH = 430;
const MINUTE = 60_000;
const demo = JSON.parse(readFileSync(join(repo, 'fixtures/demo/tour.json'), 'utf8'));

const profile = {
  version: 1,
  level: 'mid',
  goals: [
    { id: 'types', label: 'Type systems' },
    { id: 'async', label: 'Async & concurrency' },
    { id: 'testing', label: 'Testing' },
    { id: 'errors', label: 'Error handling' },
  ],
  focus: 'Getting fluent in NestJS',
  updatedAt: Date.now(),
};

function settings(theme) {
  return {
    'workbench.colorTheme': theme === 'light' ? 'Light 2026' : 'Dark 2026',
    'workbench.startupEditor': 'none',
    'workbench.tips.enabled': false,
    'workbench.secondarySideBar.defaultVisibility': 'hidden',
    'workbench.layoutControl.enabled': false,
    'window.commandCenter': false,
    'window.restoreWindows': 'none',
    'window.zoomLevel': 0,
    'editor.minimap.enabled': false,
    'editor.fontSize': 13,
    'editor.stickyScroll.enabled': false,
    'editor.lightbulb.enabled': 'off',
    'editor.scrollbar.horizontal': 'hidden',
    'breadcrumbs.enabled': false,
    'chat.disableAIFeatures': true,
    'chat.commandCenter.enabled': false,
    'git.enabled': false,
    'security.workspace.trust.enabled': false,
    'telemetry.telemetryLevel': 'off',
    'update.mode': 'none',
    'extensions.autoCheckUpdates': false,
    'extensions.ignoreRecommendations': true,
  };
}

function tourFile(workspace, sessionId, id, createdAt, overrides = {}) {
  return {
    id,
    sessionId,
    title: demo.title,
    cwd: workspace,
    overview: demo.overview,
    createdAt,
    glossary: demo.glossary,
    sections: demo.sections,
    steps: demo.steps.map((step) => ({ ...step, file: join(workspace, step.file) })),
    ...overrides,
  };
}

function writeJson(file, value) {
  mkdirSync(resolve(file, '..'), { recursive: true });
  writeFileSync(file, JSON.stringify(value));
}

function seedPlugin(home) {
  const claude = join(home, '.claude');
  writeJson(join(claude, 'plugins', 'installed_plugins.json'), {
    version: 2,
    plugins: { 'braniac@braniac': [{ scope: 'user' }] },
  });
  writeJson(join(claude, 'settings.json'), { enabledPlugins: { 'braniac@braniac': true } });
}

function seedHistory(braniac, workspace) {
  const now = Date.now();
  const sessions = [
    { id: 'session-demo', title: 'Uploads fail on flaky hotel wifi. Retry them with backoff and never send a finished file twice', tours: [['tour-past-1', demo.title, now - 3 * MINUTE], ['tour-past-0', 'Upload progress events', now - 31 * MINUTE]] },
    { id: 'session-2', title: 'Add a lint rule that enforces the law of Demeter in the API', tours: [['tour-past-2', 'Law of Demeter lint rule', now - 26 * 60 * MINUTE]] },
    { id: 'session-3', title: 'Let users revert an edited template to its original', tours: [['tour-past-3', 'Revert to original template', now - 4 * 24 * 60 * MINUTE]] },
  ];
  for (const session of sessions) {
    const dir = join(braniac, 'sessions', session.id);
    const times = session.tours.map(([, , at]) => at);
    writeJson(join(dir, 'session.json'), {
      sessionId: session.id,
      cwd: workspace,
      title: session.title,
      startedAt: Math.min(...times) - 10 * MINUTE,
      updatedAt: Math.max(...times),
    });
    for (const [id, title, at] of session.tours) {
      writeJson(join(dir, 'history', `${id}.json`), tourFile(workspace, session.id, id, at, { title }));
    }
  }
  writeJson(join(braniac, 'sessions', 'session-demo', 'history', 'tour-past-1.qa.json'), demo.exchanges.map((exchange) => ({
    ...exchange,
    file: join(workspace, exchange.file),
  })));
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed:\n${result.stdout}\n${result.stderr}`);
  }
}

function installExtension(dir) {
  const vsix = join(dir, 'braniac.vsix');
  run('npx', ['@vscode/vsce@3.9.2', 'package', '-o', vsix], repo);
  const extensions = join(dir, 'extensions');
  run(cliPath, ['--extensions-dir', extensions, '--user-data-dir', join(dir, 'cli-user-data'), '--install-extension', vsix, '--force'], repo);
  return extensions;
}

async function launch(root, theme, extensions) {
  const userData = join(root, 'user-data');
  writeJson(join(userData, 'User', 'settings.json'), settings(theme));
  const app = await electron.launch({
    executablePath,
    args: [
      join(root, WORKSPACE_NAME),
      `--user-data-dir=${userData}`,
      `--extensions-dir=${extensions}`,
      '--force-device-scale-factor=2',
      '--skip-welcome',
      '--skip-release-notes',
      '--disable-workspace-trust',
      '--use-mock-keychain',
      '--new-window',
    ],
    env: { ...process.env, HOME: join(root, 'home') },
  });
  const window = await app.firstWindow();
  await app.evaluate(({ BrowserWindow }, size) => {
    const win = BrowserWindow.getAllWindows()[0];
    win.setContentSize(size.width, size.height);
    win.center();
  }, WINDOW);
  await window.locator('.monaco-workbench').waitFor({ timeout: 60_000 });
  await window.waitForTimeout(2500);
  return { app, window };
}

async function runCommand(window, title) {
  await window.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+P' : 'Control+Shift+P');
  const input = window.locator('.quick-input-widget input');
  await input.waitFor();
  await input.fill(`>${title}`);
  await window.waitForTimeout(500);
  await window.keyboard.press('Enter');
  await window.waitForTimeout(700);
}

async function widenSidebar(window) {
  const sidebar = window.locator('.part.sidebar');
  const box = await sidebar.boundingBox();
  if (!box) {
    return;
  }
  const y = box.y + box.height / 2;
  await window.mouse.move(box.x + box.width + 1, y);
  await window.mouse.down();
  await window.mouse.move(box.x + SIDEBAR_WIDTH, y, { steps: 8 });
  await window.mouse.up();
  await window.mouse.move(WINDOW.width - 40, WINDOW.height - 120);
  await window.waitForTimeout(600);
}

async function guideFrame(window, selector) {
  for (let i = 0; i < 60; i++) {
    for (const frame of window.frames()) {
      if (await frame.locator(selector).count().catch(() => 0)) {
        return frame;
      }
    }
    await window.waitForTimeout(250);
  }
  throw new Error(`The Braniac guide never showed ${selector}`);
}

const scenarios = {
  'tour-under-the-hood': { theme: 'dark', tour: true, step: 1 },
  'tour-under-the-hood-light': { theme: 'light', tour: true, step: 1 },
  'tour-overview': { theme: 'dark', tour: true, step: 0 },
  'tour-overview-light': { theme: 'light', tour: true, step: 0 },
  'tour-complexity': { theme: 'dark', tour: true, step: 3 },
  'tour-complexity-light': { theme: 'light', tour: true, step: 3 },
  'tour-light': { theme: 'light', tour: true, step: 2 },
  'onboarding': { theme: 'dark', onboarding: true },
  'home': { theme: 'dark', home: true },
};

mkdirSync(outDir, { recursive: true });
const shared = mkdtempSync(join(tmpdir(), 'braniac-ext-'));
const extensions = installExtension(shared);
for (const [name, scenario] of Object.entries(scenarios)) {
  if (only && !only.includes(name)) {
    continue;
  }
  const root = mkdtempSync(join(tmpdir(), 'braniac-shots-'));
  try {
    const workspace = join(root, WORKSPACE_NAME);
    cpSync(join(repo, 'fixtures/demo/uploads-service'), workspace, { recursive: true });
    const home = join(root, 'home');
    const braniac = join(home, '.braniac');
    mkdirSync(braniac, { recursive: true });
    seedPlugin(home);
    if (!scenario.onboarding) {
      writeJson(join(braniac, 'profile.json'), profile);
      seedHistory(braniac, workspace);
    }
    const { app, window } = await launch(root, scenario.theme, extensions);
    try {
      if (scenario.tour) {
        writeJson(join(braniac, 'sessions', 'session-demo', 'tour.json'), tourFile(workspace, 'session-demo', 'tour-live', Date.now()));
        await window.locator('.tab', { hasText: 'retry.ts' }).first().waitFor({ timeout: 30_000 });
        await widenSidebar(window);
        await guideFrame(window, '.card.step');
        for (let i = 0; i < scenario.step; i++) {
          await runCommand(window, 'Braniac: Next Tour Step');
        }
        await runCommand(window, 'Notifications: Clear All Notifications');
      } else {
        await runCommand(window, 'Braniac: Open Guide');
        await widenSidebar(window);
        if (scenario.onboarding) {
          const frame = await guideFrame(window, '.onboarding');
          await frame.locator('[data-ob-step="0"] [data-ob-nav="1"]').click();
          await frame.locator('[data-ob-level="mid"]').click();
          await frame.locator('[data-ob-step="1"] [data-ob-nav="2"]').click();
          for (const topic of ['types', 'async', 'testing', 'errors']) {
            await frame.locator(`[data-ob-topic="${topic}"]`).click();
          }
          await runCommand(window, 'Notifications: Clear All Notifications');
        } else {
          await guideFrame(window, '.history-session');
          await runCommand(window, 'Notifications: Clear All Notifications');
        }
      }
      await window.waitForTimeout(1200);
      await window.screenshot({ path: join(outDir, `vscode-${name}.png`) });
      console.log(`captured vscode-${name}.png`);
    } finally {
      await app.close();
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
rmSync(shared, { recursive: true, force: true });
