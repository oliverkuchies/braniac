import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Plugin } from '@opencode/plugin';

import {
  type BraniacEngine,
  createEngine,
  type EngineHost,
  type ProviderProfile,
  toolDefinitions,
} from '../../shared/engine';
import { fileExists, listDir, loadSkillFiles, runProcess, sleep } from '../../shared/engine/host-helpers';

type Context = Plugin.Context;
type ToolContext = {
  readonly sessionID: string;
  readonly signal: AbortSignal;
};
type MessagePart = { type?: string; text?: string };
type EngineEvent = { type: string; sessionID: string };
type SessionMessage = { type?: string; text?: string; content?: MessagePart[] };
type MessageEntry = { role: string; text: string };
type RegisteredSkill = {
  id: string;
  name: string;
  description: string;
  path: string;
  content: string;
  autoinvoke?: boolean;
};
type ChildSpawnInput = { prompt: string; description: string };
type ChildSessionInput = {
  parentID: string;
  title: string;
  agent: string;
  location?: { directory: string };
};
type Runtime = {
  ctx: Context;
  engines: Map<string, BraniacEngine>;
  children: Map<string, string>;
  timers: Set<ReturnType<typeof setInterval>>;
  controller: AbortController;
  disposed: boolean;
};
type GlobalLockStore = { __braniacAutoTourLocks?: Map<string, number> };

const TOUR_COMMAND = 'braniac-tour';
const SETUP_COMMAND = 'braniac-setup';
const OPENCODE_PROVIDER: ProviderProfile = {
  id: 'opencode',
  name: 'OpenCode',
  cliName: 'OpenCode CLI',
  terminalName: 'OpenCode terminal',
  pluginPhrase: 'this OpenCode plugin',
  setupCommand: `/${SETUP_COMMAND}`,
  tourCommand: `/${TOUR_COMMAND}`,
  setupOffer: (command) => `Braniac: run ${command} to choose your editor and player.`,
  skillName: (name) => `braniac-${name}`,
  toolName: (name) => `braniac_${name}`,
};

const SKILLS_URL = new URL('../../claude-plugin/braniac/skills', import.meta.url);
const SKILLS_ROOT = fileURLToPath(SKILLS_URL);
const EXECUTION_STARTED = 'session.execution.started';
const EXECUTION_SUCCEEDED = 'session.execution.succeeded';
const AUTO_TOUR_LOCK_MS = 60_000;
const globalLockStore = globalThis as unknown as GlobalLockStore;
const COMMAND_DESCRIPTIONS: Record<string, string> = {
  [TOUR_COMMAND]: 'Give the user a Braniac guided tour of changed code',
  [SETUP_COMMAND]: 'Set up the Braniac player and editor choice',
};

function autoTourLocks(): Map<string, number> {
  if (!globalLockStore.__braniacAutoTourLocks) {
    globalLockStore.__braniacAutoTourLocks = new Map<string, number>();
  }
  return globalLockStore.__braniacAutoTourLocks;
}

function claimAutoTourLock(sessionID: string): boolean {
  const locks = autoTourLocks();
  const now = Date.now();
  const until = locks.get(sessionID);
  if (until !== undefined && until > now) {
    return false;
  }
  locks.set(sessionID, now + AUTO_TOUR_LOCK_MS);
  return true;
}

function releaseAutoTourLock(sessionID: string): void {
  autoTourLocks().delete(sessionID);
}

function commandText(skillID: string, args: string): string {
  const trimmed = args.trim();
  if (!trimmed) {
    return `Load the ${skillID} skill with the skill tool and follow it.`;
  }
  return `Load the ${skillID} skill with the skill tool and follow it with these arguments:\n\n${trimmed}`;
}

function adaptSkillText(text: string): string {
  return text
    .replaceAll('mcp__braniac__start_tour', 'braniac_start_tour')
    .replaceAll('mcp__braniac__say', 'braniac_say')
    .replaceAll('mcp__braniac__learner_profile', 'braniac_learner_profile')
    .replaceAll('mcp__braniac__tour_position', 'braniac_tour_position')
    .replaceAll('mcp__braniac__setup', 'braniac_setup')
    .replaceAll('braniac:voice', 'braniac-voice')
    .replaceAll('braniac:tour', TOUR_COMMAND)
    .replaceAll('braniac:setup', SETUP_COMMAND);
}

async function loadSkills(): Promise<RegisteredSkill[]> {
  const files = await loadSkillFiles(SKILLS_ROOT, ['tour', 'setup', 'voice']);
  return files.map((file) => {
    const skill: RegisteredSkill = {
      id: `braniac-${file.folder}`,
      name: `Braniac ${file.folder}`,
      description: file.description,
      path: file.path,
      content: adaptSkillText(file.body),
    };
    if (file.autoinvoke === false) {
      skill.autoinvoke = false;
    }
    return skill;
  });
}

async function readSessionDirectory(runtime: Runtime, sessionID: string): Promise<string> {
  const { session } = runtime.ctx;
  const info = await session.get({ sessionID });
  const directory = info.location.directory;
  return path.resolve(directory);
}

function userEntry(message: SessionMessage): MessageEntry | undefined {
  if (message.type !== 'user' || !message.text) {
    return undefined;
  }
  return { role: 'user', text: message.text };
}

function assistantEntry(message: SessionMessage): MessageEntry | undefined {
  if (message.type !== 'assistant' || !message.content) {
    return undefined;
  }
  const text = message.content
    .filter((part) => part.type === 'text' && part.text)
    .map((part) => part.text)
    .join('');
  if (!text) {
    return undefined;
  }
  return { role: 'assistant', text };
}

function messageEntry(message: SessionMessage): MessageEntry | undefined {
  const user = userEntry(message);
  if (user) {
    return user;
  }
  return assistantEntry(message);
}

async function readSessionMessages(runtime: Runtime, sessionID: string): Promise<MessageEntry[]> {
  const { session } = runtime.ctx;
  const messages = await session.context({ sessionID });
  const result: MessageEntry[] = [];
  for (const message of messages as SessionMessage[]) {
    const entry = messageEntry(message);
    if (entry) {
      result.push(entry);
    }
  }
  return result;
}

async function lastAssistantText(runtime: Runtime, sessionID: string): Promise<string> {
  const messages = await readSessionMessages(runtime, sessionID);
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.role === 'assistant' && message.text) {
      return message.text;
    }
  }
  return '';
}

function showToast(text: string): void {
  console.log(`Braniac: ${text}`);
}

function childSessionInput(
  sessionID: string,
  input: ChildSpawnInput,
  directory: string | undefined,
): ChildSessionInput {
  if (directory === undefined) {
    return { parentID: sessionID, title: input.description, agent: 'general' };
  }
  return { parentID: sessionID, title: input.description, agent: 'general', location: { directory } };
}

async function spawnChild(runtime: Runtime, sessionID: string, input: ChildSpawnInput): Promise<string> {
  const directory = await readSessionDirectory(runtime, sessionID).catch(() => undefined);
  const { session } = runtime.ctx;
  const createInput = childSessionInput(sessionID, input, directory);
  const child = await session.create(createInput as never);
  runtime.children.set(child.id, sessionID);
  await session.prompt({
    sessionID: child.id,
    text: input.prompt,
    delivery: 'queue',
  });
  return child.id;
}

function createHost(runtime: Runtime, sessionID: string): EngineHost {
  const { ctx } = runtime;
  const { storage } = ctx;
  return {
    provider: OPENCODE_PROVIDER,
    session: {
      id: async () => sessionID,
      cwd: () => readSessionDirectory(runtime, sessionID),
      root: async () => undefined,
      messages: () => readSessionMessages(runtime, sessionID),
    },
    fs: {
      read: (file) => fs.readFile(file, 'utf8'),
      write: async (file, text) => {
        const folder = path.dirname(file);
        await fs.mkdir(folder, { recursive: true });
        await fs.writeFile(file, text, 'utf8');
      },
      list: listDir,
      exists: fileExists,
    },
    env: {
      get: async (name) => process.env[name],
    },
    clock: {
      now: async () => Date.now(),
      sleep,
      every: (ms, callback) => {
        const timer = setInterval(callback, ms);
        runtime.timers.add(timer);
      },
    },
    process: {
      run: runProcess,
    },
    ui: {
      toast: (text) => {
        showToast(text);
      },
      log: (text, options) => {
        if (options?.to === 'debug') {
          console.debug(text);
          return;
        }
        console.log(text);
      },
    },
    store: {
      get: (key) => storage.get(key),
      set: (key, value) => {
        const json = value as Parameters<typeof storage.set>[1];
        return storage.set(key, json);
      },
    },
    agent: {
      async spawn(input) {
        if (input.task === 'tour' && !claimAutoTourLock(sessionID)) {
          return {};
        }
        try {
          const agentId = await spawnChild(runtime, sessionID, input);
          return { agentId };
        } catch (error) {
          if (input.task === 'tour') {
            releaseAutoTourLock(sessionID);
          }
          throw error;
        }
      },
    },
    tool: {
      register: async () => undefined,
    },
    prompt: {
      suggest: async () => undefined,
    },
  };
}

async function resolveParentSession(runtime: Runtime, sessionID: string): Promise<string | undefined> {
  const known = runtime.children.get(sessionID);
  if (known) {
    return known;
  }
  if (runtime.disposed) {
    return undefined;
  }
  const { session } = runtime.ctx;
  const info = await session.get({ sessionID }).catch(() => undefined);
  const parentID = info?.parentID;
  if (parentID) {
    runtime.children.set(sessionID, parentID);
    return parentID;
  }
  return undefined;
}

async function engineFor(runtime: Runtime, requestedSessionID: string): Promise<BraniacEngine> {
  const parentID = await resolveParentSession(runtime, requestedSessionID);
  const sessionID = parentID ?? requestedSessionID;
  const existing = runtime.engines.get(sessionID);
  if (existing) {
    return existing;
  }
  const host = createHost(runtime, sessionID);
  const { options } = runtime.ctx;
  const autoTour = options.autoTour !== false;
  const engine = createEngine(host, { autoTour });
  runtime.engines.set(sessionID, engine);
  await engine.startSession().catch(() => undefined);
  return engine;
}

async function onExecutionStarted(runtime: Runtime, sessionID: string): Promise<void> {
  const parentID = await resolveParentSession(runtime, sessionID);
  if (parentID !== undefined) {
    return;
  }
  const engine = await engineFor(runtime, sessionID);
  engine.beginTurn();
}

async function onExecutionSucceeded(runtime: Runtime, sessionID: string): Promise<void> {
  if (runtime.disposed) {
    return;
  }
  const parentID = await resolveParentSession(runtime, sessionID);
  if (parentID !== undefined) {
    const engine = await engineFor(runtime, parentID);
    const answer = await lastAssistantText(runtime, sessionID);
    await engine.finishAgent(sessionID, answer).catch(() => undefined);
    releaseAutoTourLock(parentID);
    return;
  }
  const engine = await engineFor(runtime, sessionID);
  await engine.completeTurn({ reason: 'answer' });
}

async function handleEvent(runtime: Runtime, event: EngineEvent): Promise<void> {
  if (runtime.disposed) {
    return;
  }
  if (event.type === EXECUTION_STARTED) {
    await onExecutionStarted(runtime, event.sessionID).catch(() => undefined);
    return;
  }
  if (event.type === EXECUTION_SUCCEEDED) {
    await onExecutionSucceeded(runtime, event.sessionID).catch(() => undefined);
  }
}

async function subscribeEvents(runtime: Runtime): Promise<void> {
  const { event } = runtime.ctx;
  try {
    const signal = runtime.controller.signal;
    const stream = event.subscribe({ types: [EXECUTION_STARTED, EXECUTION_SUCCEEDED], signal });
    for await (const item of stream) {
      if (runtime.disposed) {
        break;
      }
      const sessionID = item.data.sessionID;
      await handleEvent(runtime, { type: item.type, sessionID });
    }
  } catch {
    // The plugin is disappearing when the subscription aborts.
  }
}

async function registerTools(runtime: Runtime): Promise<void> {
  const definitions = toolDefinitions(OPENCODE_PROVIDER);
  const { tool } = runtime.ctx;
  await tool.transform((editor) => {
    editor.namespace({ name: 'braniac', description: 'Braniac guided code tours and answers' });
    for (const definition of definitions) {
      editor.add({
        name: definition.name,
        description: definition.description,
        input: definition.inputSchema as never,
        options: { namespace: 'braniac' },
        execute: async (input, context: ToolContext) => {
          const engine = await engineFor(runtime, context.sessionID);
          const outcome = await engine.runTool(definition.name, input, context.signal);
          if ('deny' in outcome) {
            return { content: outcome.deny };
          }
          return { content: outcome.result };
        },
      });
    }
  });
}

async function registerSkills(runtime: Runtime): Promise<void> {
  const skills = await loadSkills();
  const { skill: skillDomain } = runtime.ctx;
  await skillDomain.transform((editor) => {
    for (const skill of skills) {
      const entry: RegisteredSkill = {
        id: skill.id,
        name: skill.name,
        description: skill.description,
        path: skill.path,
        content: skill.content,
      };
      if (skill.autoinvoke === false) {
        entry.autoinvoke = false;
      }
      editor.add(entry as never);
    }
  });
}

async function registerCommands(runtime: Runtime): Promise<void> {
  const { command } = runtime.ctx;
  await command.transform((editor) => {
    for (const name of [TOUR_COMMAND, SETUP_COMMAND]) {
      editor.add({
        name,
        description: COMMAND_DESCRIPTIONS[name],
        execute: async ({ sessionID, prompt, delivery }) => {
          const text = commandText(name, prompt.text);
          const { session } = runtime.ctx;
          await session.prompt({ sessionID, text, delivery });
        },
      });
    }
  });
}

export default Plugin.define({
  id: 'braniac',
  async setup(ctx) {
    const runtime: Runtime = {
      ctx,
      engines: new Map<string, BraniacEngine>(),
      children: new Map<string, string>(),
      timers: new Set<ReturnType<typeof setInterval>>(),
      controller: new AbortController(),
      disposed: false,
    };
    await registerTools(runtime);
    await registerSkills(runtime);
    await registerCommands(runtime);
    void subscribeEvents(runtime);
    return () => {
      runtime.disposed = true;
      runtime.controller.abort();
      for (const timer of runtime.timers) {
        clearInterval(timer);
      }
      runtime.timers.clear();
      runtime.engines.clear();
      runtime.children.clear();
    };
  },
});

export { OPENCODE_PROVIDER };
