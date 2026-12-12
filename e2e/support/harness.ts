import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import {
  _electron as electron,
  type ElectronApplication,
  expect,
  type Frame,
  type Page,
  test as base,
} from 'playwright/test';

export const REPO = resolve(__dirname, '../..');
export const VSCODE_APP = process.env.VSCODE_APP ?? '/Applications/Visual Studio Code.app';
const VSCODE_EXECUTABLE = join(VSCODE_APP, 'Contents/MacOS/Code');
const WORKSPACE_NAME = 'uploads-service';
const WINDOW = { width: 1440, height: 900 };
const SIDEBAR_WIDTH = 430;

const DEMO_PATH = join(REPO, 'fixtures/demo/tour.json');
const DEMO_CONTENT = readFileSync(DEMO_PATH, 'utf8');
const DEMO = JSON.parse(DEMO_CONTENT);

const SETTINGS_FILE = 'settings.json';
const PLUGIN_ID = 'braniac@braniac';
const QUICK_INPUT_SELECTOR = '.quick-input-widget input';
const VISIBLE_STATE = 'visible';
const FAILURE_SCREENSHOT = 'failure.png';

export type Complexity = { time?: string; space?: string; note?: string };

export type TourStep = {
  file: string;
  line: number;
  endLine?: number;
  code?: string;
  source?: string;
  diff?: { kind: 'add' | 'del' | 'context' | 'gap'; text: string }[];
  remember?: string[];
  title?: string;
  what: string;
  explain?: string;
  complexity?: Complexity;
  note?: string;
  why?: string;
  take?: string;
  learn?: string;
  watch?: string;
  section?: number;
};

export type Tour = {
  id: string;
  sessionId: string;
  title: string;
  cwd?: string;
  overview?: string;
  benefit?: string;
  question?: string;
  glossary?: { term: string; definition: string }[];
  createdAt: number;
  sections?: { title: string; kind?: string; summary?: string }[];
  steps: TourStep[];
  recall?: {
    question: string;
    answer: string;
    hint?: string;
    concept?: string;
    why?: string;
    step?: number;
  }[];
  activities?: {
    id: string;
    kind: string;
    prompt: string;
    concept?: string;
    step?: number;
    explain: string;
    payload: Record<string, unknown>;
  }[];
};

export type Profile = {
  version: 1;
  level: 'new' | 'junior' | 'mid' | 'senior';
  goals: { id: string; label: string }[];
  focus?: string;
  quiz?: { enabled: boolean; questions: number };
  updatedAt: number;
};

export const PROFILE: Profile = {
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

export function demoSteps(workspace: string): TourStep[] {
  return DEMO.steps.map((step: TourStep) => ({ ...step, file: join(workspace, step.file) }));
}

export function demoTour(workspace: string, sessionId: string, overrides: Partial<Tour> = {}): Tour {
  return {
    id: `tour-${Date.now()}`,
    sessionId,
    title: DEMO.title,
    cwd: workspace,
    overview: DEMO.overview,
    createdAt: Date.now(),
    glossary: DEMO.glossary,
    sections: DEMO.sections,
    steps: demoSteps(workspace),
    ...overrides,
  };
}

export type Paths = {
  root: string;
  workspace: string;
  home: string;
  braniac: string;
  claude: string;
  userData: string;
};

type Json = Record<string, unknown>;

function readJsonFile(file: string): Json | undefined {
  try {
    const content = readFileSync(file, 'utf8');
    const parsed: unknown = JSON.parse(content);
    return parsed as Json;
  } catch {
    return undefined;
  }
}

function writeJsonFile(file: string, value: unknown): void {
  const directory = dirname(file);
  mkdirSync(directory, { recursive: true });
  const serialized = JSON.stringify(value);
  writeFileSync(file, serialized);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, ms));
}

export type WaitForOptions = {
  timeout?: number;
  interval?: number;
};

type ProbeResult<T> = { ok: true; value: T } | { ok: false; caught: boolean; error?: unknown };

function probeOnce<T>(probe: () => T | undefined | false): ProbeResult<T> {
  try {
    const value = probe();
    if (value) {
      return { ok: true, value };
    }
    return { ok: false, caught: false };
  } catch (error) {
    return { ok: false, caught: true, error };
  }
}

function timeoutError(timeout: number, description: string, lastError: unknown): Error {
  let suffix = '';
  if (lastError) {
    suffix = `: ${String(lastError)}`;
  }
  return new Error(`Timed out after ${timeout}ms waiting for ${description}${suffix}`);
}

function resolveTimeout(options: WaitForOptions): number {
  if (options.timeout !== undefined) {
    return options.timeout;
  }
  return 20_000;
}

function resolveInterval(options: WaitForOptions): number {
  if (options.interval !== undefined) {
    return options.interval;
  }
  return 100;
}

function nextLastError<T>(result: ProbeResult<T>, previous: unknown): unknown {
  if (!result.ok && result.caught) {
    return result.error;
  }
  return previous;
}

export async function waitFor<T>(
  probe: () => T | undefined | false,
  description: string,
  options: WaitForOptions = {},
): Promise<T> {
  const timeout = resolveTimeout(options);
  const interval = resolveInterval(options);
  const deadline = Date.now() + timeout;
  let lastError: unknown;
  for (;;) {
    const result = probeOnce(probe);
    if (result.ok) {
      return result.value;
    }
    lastError = nextLastError(result, lastError);
    if (Date.now() > deadline) {
      throw timeoutError(timeout, description, lastError);
    }
    await delay(interval);
  }
}

export type BraniacFiles = {
  paths: Paths;
  braniac: (relative: string) => string;
  claude: (relative: string) => string;
  json: (relative: string, value: unknown) => void;
  claudeJson: (relative: string, value: unknown) => void;
  read: (relative: string) => Json | undefined;
  exists: (relative: string) => boolean;
  waitForJson: <T = Json>(relative: string, predicate?: (value: T) => boolean, timeout?: number) => Promise<T>;
  writeProfile: (profile?: Profile) => void;
  writeTour: (sessionId: string, tour: Tour, options?: { history?: boolean }) => void;
  writeHistoryTour: (sessionId: string, tour: Tour) => void;
  writeSession: (sessionId: string, meta: Json) => void;
  installPlugin: (options?: { scope?: 'user' | 'project'; projectPath?: string; enabled?: boolean }) => void;
  setPluginEnabled: (enabled: boolean) => void;
  writeText: (relative: string, text: string) => void;
  readWorkspace: (relative: string) => string;
  writeWorkspace: (relative: string, text: string) => void;
};

function makeFiles(paths: Paths): BraniacFiles {
  const braniac = (relative: string) => join(paths.braniac, relative);
  const claude = (relative: string) => join(paths.claude, relative);
  const json = (relative: string, value: unknown) => {
    const target = braniac(relative);
    writeJsonFile(target, value);
  };
  const claudeJson = (relative: string, value: unknown) => {
    const target = claude(relative);
    writeJsonFile(target, value);
  };
  const read = (relative: string) => {
    const target = braniac(relative);
    return readJsonFile(target);
  };
  const writeText = (relative: string, text: string) => {
    const target = braniac(relative);
    const directory = dirname(target);
    mkdirSync(directory, { recursive: true });
    writeFileSync(target, text);
  };

  return {
    paths,
    braniac,
    claude,
    json,
    claudeJson,
    read,
    exists: (relative) => {
      const target = braniac(relative);
      return existsSync(target);
    },
    waitForJson: <T = Json>(relative: string, predicate = () => true, timeout = 20_000) =>
      waitFor<T>(
        () => {
          const target = braniac(relative);
          if (!existsSync(target)) {
            return undefined;
          }
          const value = readJsonFile(target);
          if (value !== undefined && predicate(value as T)) {
            return value as T;
          }
          return undefined;
        },
        `~/.braniac/${relative}`,
        { timeout },
      ),
    writeProfile: (profile = PROFILE) => json('profile.json', profile),
    writeTour: (sessionId, tour, options = {}) => {
      if (options.history !== false) {
        json(`sessions/${sessionId}/history/${tour.id}.json`, tour);
      }
      json(`sessions/${sessionId}/tour.json`, tour);
    },
    writeHistoryTour: (sessionId, tour) => json(`sessions/${sessionId}/history/${tour.id}.json`, tour),
    writeSession: (sessionId, meta) => json(`sessions/${sessionId}/session.json`, meta),
    installPlugin: ({ scope = 'user', projectPath, enabled } = {}) => {
      const pluginEntry: { scope: string; projectPath?: string } = { scope };
      if (projectPath) {
        pluginEntry.projectPath = projectPath;
      }
      claudeJson('plugins/installed_plugins.json', {
        version: 2,
        plugins: {
          [PLUGIN_ID]: [pluginEntry],
        },
      });
      if (enabled !== undefined) {
        claudeJson(SETTINGS_FILE, { enabledPlugins: { [PLUGIN_ID]: enabled } });
      }
    },
    setPluginEnabled: (enabled) => claudeJson(SETTINGS_FILE, { enabledPlugins: { [PLUGIN_ID]: enabled } }),
    writeText,
    readWorkspace: (relative) => {
      const target = join(paths.workspace, relative);
      return readFileSync(target, 'utf8');
    },
    writeWorkspace: (relative, text) => {
      const target = join(paths.workspace, relative);
      const directory = dirname(target);
      mkdirSync(directory, { recursive: true });
      writeFileSync(target, text);
    },
  };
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
    const tempRoot = tmpdir();
    const prefix = join(tempRoot, 'braniac-e2e-');
    const root = mkdtempSync(prefix);
    const paths: Paths = {
      root,
      workspace: join(root, WORKSPACE_NAME),
      home: join(root, 'home'),
      braniac: join(root, 'home', '.braniac'),
      claude: join(root, 'home', '.claude'),
      userData: join(root, 'user-data'),
    };
    try {
      const fixtureWorkspace = join(REPO, 'fixtures/demo/uploads-service');
      cpSync(fixtureWorkspace, paths.workspace, { recursive: true });
      mkdirSync(paths.braniac, { recursive: true });
      mkdirSync(paths.claude, { recursive: true });
      const userDir = join(paths.userData, 'User');
      mkdirSync(userDir, { recursive: true });
      const settingsFile = join(paths.userData, 'User', SETTINGS_FILE);
      writeJsonFile(settingsFile, SETTINGS);
      const files = makeFiles(paths);
      await use(files);
    } finally {
      rmSync(root, { recursive: true, force: true });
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
