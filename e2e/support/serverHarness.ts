import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { chromium, expect, type Page, test as base } from 'playwright/test';

import { type BraniacFiles, createTempFiles, REPO, type Tour, waitFor } from './fixtures';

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

const MAIN = join(REPO, 'out/cli/main.js');
const TOURS_PATTERN = /Tours:\s+(http:\/\/\S+)/;
const FAILURE_SCREENSHOT = 'failure.png';
const GUIDE_SELECTOR = '#content';
const STARTUP_TIMEOUT_MS = 20_000;
const GUIDE_TIMEOUT_MS = 30_000;
const LOG_TIMEOUT_MS = 20_000;
const VIEWPORT = { width: 1440, height: 900 };

type ProcessState = {
  child: ChildProcessWithoutNullStreams;
  logs: string[];
  errors: string[];
  urlPromise: Promise<string>;
};

function collectLines(onLine: (line: string) => void): (chunk: Buffer | string) => void {
  let buffer = '';
  return (chunk) => {
    buffer += String(chunk);
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (line.trim()) {
        onLine(line);
      }
    }
  };
}

function waitForUrl(process: ProcessState): Promise<string> {
  const found = process.logs
    .map((line) => TOURS_PATTERN.exec(line)?.[1])
    .find((url): url is string => url !== undefined);
  if (found) {
    return Promise.resolve(found);
  }
  return process.urlPromise;
}

function startProcess(files: BraniacFiles): ProcessState {
  if (!existsSync(MAIN)) {
    throw new Error('The CLI bundle is missing. Run "npm run cli:build" first.');
  }
  const logs: string[] = [];
  const errors: string[] = [];
  let resolveUrl: (url: string) => void = () => undefined;
  let rejectUrl: (error: Error) => void = () => undefined;
  const urlPromise = new Promise<string>((resolve, reject) => {
    resolveUrl = resolve;
    rejectUrl = reject;
  });
  const child = spawn(process.execPath, [MAIN, '--folder', files.paths.workspace, '--no-open', '--port', '0'], {
    env: {
      ...process.env,
      HOME: files.paths.home,
      BRANIAC_HOME: files.paths.braniac,
      CLAUDE_CONFIG_DIR: files.paths.claude,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const onStdout = collectLines((line) => {
    logs.push(line);
    const match = TOURS_PATTERN.exec(line);
    if (match) {
      resolveUrl(match[1]);
    }
  });
  const onStderr = collectLines((line) => errors.push(line));
  child.stdout.on('data', onStdout);
  child.stderr.on('data', onStderr);
  child.on('error', (error) => rejectUrl(error));
  child.on('exit', (code) => {
    if (code !== 0) {
      const joined = errors.join('\n');
      const failure = new Error(`The CLI server exited with code ${code}: ${joined}`);
      rejectUrl(failure);
    }
  });

  return { child, logs, errors, urlPromise };
}

async function stopProcess(process: ProcessState): Promise<void> {
  const { child } = process;
  if (child.exitCode !== null) {
    return;
  }
  child.kill('SIGTERM');
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, 3000));
  await Promise.race([exited, timeout]);
  if (child.exitCode === null) {
    child.kill('SIGKILL');
  }
}

async function waitForSelector(page: Page, selector: string): Promise<void> {
  await page.locator(selector).first().waitFor({ state: 'attached', timeout: GUIDE_TIMEOUT_MS });
}

function waitForWindowFile(files: BraniacFiles): Promise<string> {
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
  }, 'the CLI server to write its presence heartbeat');
}

export type ServerSession = {
  files: BraniacFiles;
  page: Page;
  url: string;
  logs: string[];
  errors: string[];
  openGuide: (selector?: string) => Promise<Page>;
  startTour: (sessionId: string, tour: Tour, selector?: string) => Promise<Page>;
  waitForLog: (text: string, timeout?: number) => Promise<string>;
  waitForWindowFile: () => Promise<string>;
  close: () => Promise<void>;
};

function startupTimeout(): Promise<never> {
  return new Promise<never>((_, reject) => {
    const fail = () => {
      const error = new Error('Timed out waiting for the CLI server to start.');
      reject(error);
    };
    setTimeout(fail, STARTUP_TIMEOUT_MS);
  });
}

export type Session = ServerSession;

async function launchOnce(files: BraniacFiles): Promise<ServerSession> {
  const process = startProcess(files);
  const url = await Promise.race([waitForUrl(process), startupTimeout()]);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: VIEWPORT });
  const page = await context.newPage();
  let isClosed = false;

  const openGuide = async (selector = GUIDE_SELECTOR): Promise<Page> => {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await waitForSelector(page, selector);
    return page;
  };

  const session: ServerSession = {
    files,
    page,
    url,
    logs: process.logs,
    errors: process.errors,
    openGuide,
    startTour: async (sessionId, tour, selector = '.card.step') => {
      const guide = await openGuide(GUIDE_SELECTOR);
      files.writeTour(sessionId, tour);
      await waitForSelector(guide, selector);
      return guide;
    },
    waitForLog: (text, timeout = LOG_TIMEOUT_MS) =>
      waitFor(() => process.logs.find((line) => line.includes(text)), `the CLI server log to contain "${text}"`, {
        timeout,
      }),
    waitForWindowFile: () => waitForWindowFile(files),
    close: async () => {
      if (isClosed) {
        return;
      }
      isClosed = true;
      await context.close().catch(() => undefined);
      await browser.close().catch(() => undefined);
      await stopProcess(process);
    },
  };

  return session;
}

type Fixtures = {
  files: BraniacFiles;
  launch: () => Promise<ServerSession>;
};

export const test = base.extend<Fixtures>({
  files: async ({}, use) => {
    const { files, cleanup } = createTempFiles();
    try {
      await use(files);
    } finally {
      cleanup();
    }
  },

  launch: async ({ files }, use, testInfo) => {
    const sessions: ServerSession[] = [];
    const launchSession = async () => {
      const session = await launchOnce(files);
      sessions.push(session);
      return session;
    };

    await use(launchSession);

    for (const session of sessions) {
      if (testInfo.status !== testInfo.expectedStatus) {
        try {
          const screenshotPath = testInfo.outputPath(FAILURE_SCREENSHOT);
          await session.page.screenshot({ path: screenshotPath });
          await testInfo.attach('failure', { path: screenshotPath, contentType: 'image/png' });
        } catch {
          // The page may already be gone.
        }
      }
      await session.close().catch(() => undefined);
    }
  },
});

export { expect };
