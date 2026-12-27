import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export const REPO = resolve(__dirname, '../..');
const WORKSPACE_NAME = 'uploads-service';

const DEMO_PATH = join(REPO, 'fixtures/demo/tour.json');
const DEMO_CONTENT = readFileSync(DEMO_PATH, 'utf8');
const DEMO = JSON.parse(DEMO_CONTENT);

const SETTINGS_FILE = 'settings.json';
const PLUGIN_ID = 'braniac@braniac';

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
  continues?: boolean;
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

export function readJsonFile(file: string): Json | undefined {
  try {
    const content = readFileSync(file, 'utf8');
    const parsed: unknown = JSON.parse(content);
    return parsed as Json;
  } catch {
    return undefined;
  }
}

export function writeJsonFile(file: string, value: unknown): void {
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

export function makeFiles(paths: Paths): BraniacFiles {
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

export type TempFiles = { files: BraniacFiles; cleanup: () => void };

export function createTempFiles(): TempFiles {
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
  const fixtureWorkspace = join(REPO, 'fixtures/demo/uploads-service');
  cpSync(fixtureWorkspace, paths.workspace, { recursive: true });
  mkdirSync(paths.braniac, { recursive: true });
  mkdirSync(paths.claude, { recursive: true });
  const userDir = join(paths.userData, 'User');
  mkdirSync(userDir, { recursive: true });
  const files = makeFiles(paths);
  return {
    files,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}
