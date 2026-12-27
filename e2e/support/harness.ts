import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import {
  _electron as electron,
  type ElectronApplication,
  expect,
  type Frame,
  type Page,
  test as base,
} from 'playwright/test';

import { type BraniacFiles, createTempFiles, readJsonFile, REPO, type Tour, waitFor, writeJsonFile } from './fixtures';

export {
  type BraniacFiles,
  demoSteps,
  demoTour,
  PROFILE,
  type Profile,
  readJsonFile,
  REPO,
  type Tour,
  type TourStep,
  waitFor,
  type WaitForOptions,
  writeJsonFile,
} from './fixtures';

export const VSCODE_APP = process.env.VSCODE_APP ?? '/Applications/Visual Studio Code.app';
const VSCODE_EXECUTABLE = join(VSCODE_APP, 'Contents/MacOS/Code');
const WINDOW = { width: 1440, height: 900 };
const SIDEBAR_WIDTH = 430;
const SETTINGS_FILE = 'settings.json';
const QUICK_INPUT_SELECTOR = '.quick-input-widget input';
const VISIBLE_STATE = 'visible';
const FAILURE_SCREENSHOT = 'failure.png';

function delay(ms: number): Promise<void> {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, ms));
}

const SETTINGS = {
  'workbench.colorTheme': 'Dark 2026',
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

export type LaunchOptions = {
  env?: Record<string, string>;
  args?: string[];
  timeout?: number;
};

export type Session = {
  app: ElectronApplication;
  window: Page;
  files: BraniacFiles;
  runCommand: (title: string) => Promise<void>;
  quickInput: () => Promise<ReturnType<Page['locator']>>;
  pick: (text: string) => Promise<void>;
  openFile: (pattern: string) => Promise<void>;
  findFrame: (selector: string, timeout?: number) => Promise<Frame>;
  openGuide: (selector?: string) => Promise<Frame>;
  startTour: (sessionId: string, tour: Tour, selector?: string) => Promise<Frame>;
  widenSidebar: () => Promise<void>;
  notificationText: () => Promise<string>;
  clearNotifications: () => Promise<void>;
  waitForWindowFile: () => Promise<string>;
  close: () => Promise<void>;
};

function commandPaletteShortcut(): string {
  if (process.platform === 'darwin') {
    return 'Meta+Shift+P';
  }
  return 'Control+Shift+P';
}

function quickOpenShortcut(): string {
  if (process.platform === 'darwin') {
    return 'Meta+P';
  }
  return 'Control+P';
}

async function runCommand(window: Page, title: string): Promise<void> {
  await window.keyboard.press('Escape');
  await window.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const shortcut = commandPaletteShortcut();
  await window.keyboard.press(shortcut);
  const input = window.locator(QUICK_INPUT_SELECTOR);
  await input.waitFor({ state: VISIBLE_STATE });
  await input.fill(`>${title}`);
  await window.waitForTimeout(400);
  await window.keyboard.press('Enter');
  await window.waitForTimeout(600);
}

async function widenSidebar(window: Page): Promise<void> {
  const sidebar = window.locator('.part.sidebar');
  const box = await sidebar.boundingBox().catch(() => undefined);
  if (!box || box.width >= SIDEBAR_WIDTH) {
    return;
  }
  const y = box.y + box.height / 2;
  await window.mouse.move(box.x + box.width + 1, y);
  await window.mouse.down();
  await window.mouse.move(box.x + SIDEBAR_WIDTH, y, { steps: 8 });
  await window.mouse.up();
  await window.mouse.move(WINDOW.width - 40, WINDOW.height - 120);
  await window.waitForTimeout(500);
}

async function frameMatches(frame: Frame, selector: string): Promise<boolean> {
  if (!frame.url().startsWith('vscode-webview://')) {
    return false;
  }
  try {
    const locator = frame.locator(selector);
    const count = await locator.count();
    return count > 0;
  } catch {
    return false;
  }
}

async function findFrameInWindow(window: Page, selector: string): Promise<Frame | undefined> {
  for (const frame of window.frames()) {
    const matches = await frameMatches(frame, selector);
    if (matches) {
      return frame;
    }
  }
  return undefined;
}

async function findFrame(window: Page, selector: string, timeout = 45_000): Promise<Frame> {
  const deadline = Date.now() + timeout;
  for (;;) {
    const frame = await findFrameInWindow(window, selector);
    if (frame) {
      return frame;
    }
    if (Date.now() > deadline) {
      throw new Error(`The Braniac guide never showed ${selector}`);
    }
    await window.waitForTimeout(250);
  }
}

async function openGuide(window: Page, selector = '#content'): Promise<Frame> {
  await runCommand(window, 'Braniac: Open Tours');
  await window.waitForTimeout(500);
  await widenSidebar(window);
  return findFrame(window, selector);
}

async function notificationText(window: Page): Promise<string> {
  const items = window.locator('.notifications-toasts .notification-list-item');
  const count = await items.count();
  const texts: string[] = [];
  for (let i = 0; i < count; i++) {
    const itemText = await items.nth(i).innerText();
    const trimmed = itemText.trim();
    texts.push(trimmed);
  }
  return texts.join('\n');
}

async function clearNotifications(window: Page): Promise<void> {
  await runCommand(window, 'Notifications: Clear All Notifications');
}

async function waitForWindowFile(files: BraniacFiles): Promise<string> {
  return waitFor(() => {
    const dir = files.braniac('windows');
    if (!existsSync(dir)) {
      return undefined;
    }
    const names = readdirSync(dir).filter((name) => name.endsWith('.json'));
    if (names.length) {
      return join(dir, names[0]);
    }
    return undefined;
  }, 'the extension to write its presence heartbeat');
}

function storedSettings(value: Json | undefined): Json {
  if (value !== undefined) {
    return value;
  }
  return {};
}

function launchArgs(options: LaunchOptions): string[] {
  if (options.args !== undefined) {
    return options.args;
  }
  return [];
}

function launchTimeout(options: LaunchOptions): number {
  if (options.timeout !== undefined) {
    return options.timeout;
  }
  return 60_000;
}

async function launchOnce(files: BraniacFiles, options: LaunchOptions = {}): Promise<Session> {
  const settingsFile = join(files.paths.userData, 'User', SETTINGS_FILE);
  const existingSettings = readJsonFile(settingsFile);
  const mergedSettings = storedSettings(existingSettings);
  writeJsonFile(settingsFile, { ...SETTINGS, ...mergedSettings });
  const extensionsDir = join(files.paths.root, 'extensions');
  mkdirSync(extensionsDir, { recursive: true });
  const extraArgs = launchArgs(options);
  const timeout = launchTimeout(options);

  const env: Record<string, string> = {
    ...process.env,
    HOME: files.paths.home,
    CLAUDE_CONFIG_DIR: files.paths.claude,
    ...options.env,
  } as Record<string, string>;

  const app = await electron.launch({
    executablePath: VSCODE_EXECUTABLE,
    args: [
      files.paths.workspace,
      `--user-data-dir=${files.paths.userData}`,
      `--extensions-dir=${extensionsDir}`,
      `--extensionDevelopmentPath=${REPO}`,
      '--skip-welcome',
      '--skip-release-notes',
      '--disable-workspace-trust',
      '--use-mock-keychain',
      '--new-window',
      ...extraArgs,
    ],
    env,
    timeout,
  });

  const window = await app.firstWindow();
  try {
    await window.locator('.monaco-workbench').waitFor({ timeout: 60_000 });
    await app
      .evaluate(({ BrowserWindow }, size) => {
        const win = BrowserWindow.getAllWindows()[0];
        if (win) {
          win.setContentSize(size.width, size.height);
          win.center();
        }
      }, WINDOW)
      .catch(() => undefined);
    await waitForWindowFile(files);
  } catch (error) {
    await app.close().catch(() => undefined);
    throw error;
  }

  let isClosed = false;

  const session: Session = {
    app,
    window,
    files,
    runCommand: (title) => runCommand(window, title),
    quickInput: async () => {
      const input = window.locator(QUICK_INPUT_SELECTOR);
      await input.waitFor({ state: VISIBLE_STATE });
      return input;
    },
    pick: async (text) => {
      const input = session.quickInput;
      const field = await input();
      await field.fill(text);
      await window.waitForTimeout(400);
      await window.keyboard.press('Enter');
      await window.waitForTimeout(600);
    },
    openFile: async (pattern) => {
      const shortcut = quickOpenShortcut();
      await window.keyboard.press(shortcut);
      const input = window.locator(QUICK_INPUT_SELECTOR);
      await input.waitFor({ state: VISIBLE_STATE });
      await input.fill(pattern);
      await window.waitForTimeout(400);
      await window.keyboard.press('Enter');
      await window.waitForTimeout(800);
    },
    findFrame: (selector, timeout) => findFrame(window, selector, timeout),
    openGuide: (selector) => openGuide(window, selector),
    startTour: async (sessionId, tour, selector = '.card.step') => {
      const frame = await openGuide(window, '#content');
      files.writeTour(sessionId, tour);
      await findFrame(window, selector);
      return frame;
    },
    widenSidebar: async () => {
      await widenSidebar(window);
    },
    notificationText: () => notificationText(window),
    clearNotifications: () => clearNotifications(window),
    waitForWindowFile: () => waitForWindowFile(files),
    close: async () => {
      if (isClosed) {
        return;
      }
      isClosed = true;
      await app.close();
    },
  };

  return session;
}

async function launch(files: BraniacFiles, options: LaunchOptions = {}): Promise<Session> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      return await launchOnce(files, options);
    } catch (error) {
      lastError = error;
      await delay(1500);
    }
  }
  throw lastError;
}

type Fixtures = {
  files: BraniacFiles;
  launch: (options?: LaunchOptions) => Promise<Session>;
};

export const test = base.extend<Fixtures>({
  files: async ({}, use) => {
    const { files, cleanup } = createTempFiles();
    try {
      const settingsFile = join(files.paths.userData, 'User', SETTINGS_FILE);
      writeJsonFile(settingsFile, SETTINGS);
      await use(files);
    } finally {
      cleanup();
    }
  },

  launch: async ({ files }, use, testInfo) => {
    const sessions: Session[] = [];
    const launchSession = async (options?: LaunchOptions) => {
      const session = await launch(files, options);
      sessions.push(session);
      return session;
    };

    await use(launchSession);

    for (const session of sessions) {
      if (testInfo.status !== testInfo.expectedStatus) {
        try {
          const screenshotPath = testInfo.outputPath(FAILURE_SCREENSHOT);
          await session.window.screenshot({ path: screenshotPath });
          await testInfo.attach('failure', { path: screenshotPath, contentType: 'image/png' });
        } catch {
          // The window may already be gone.
        }
      }
      await session.close().catch(() => undefined);
    }
  },
});

export { expect };
