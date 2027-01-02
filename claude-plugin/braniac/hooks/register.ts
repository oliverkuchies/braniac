import type { EngineInterface, Register } from 'claude-code';

import { type BraniacEngine, createEngine, type EngineHost, type ProviderProfile } from '../engine';

const CLAUDE_PROVIDER: ProviderProfile = {
  id: 'claude-code',
  name: 'Claude Code',
  cliName: 'Claude Code CLI',
  terminalName: 'Claude Code terminal',
  pluginPhrase: 'this Claude Code plugin',
  setupCommand: '/braniac:setup',
  tourCommand: '/braniac:tour',
  setupOffer: (command) =>
    `Braniac: which editor do you use? Press Tab then Enter, or run ${command}, for setup steps.`,
  skillName: (name) => `braniac:${name}`,
  toolName: (name) => `mcp__braniac__${name}`,
};

function claudeHost($: EngineInterface): EngineHost {
  return {
    provider: CLAUDE_PROVIDER,
    session: {
      id: () => $.session.id(),
      cwd: () => $.session.cwd(),
      root: () => $.session.root(),
      messages: () => $.session.messages(),
    },
    fs: {
      read: (path) => $.fs.read(path),
      write: (path, text) => $.fs.write(path, text),
      list: (path) => $.fs.list(path),
      exists: (path) => $.fs.exists(path),
    },
    env: {
      get: async (name) => {
        if (name === 'HOME') {
          return $.env.get('HOME');
        }
        if (name === 'USERPROFILE') {
          return $.env.get('USERPROFILE');
        }
        return undefined;
      },
    },
    clock: {
      now: () => $.clock.now(),
      sleep: (ms, options) => $.clock.sleep(ms, options),
      every: (ms, callback) => {
        $.clock.every(ms, callback);
      },
    },
    process: {
      async run(argv, options) {
        const ran = await $.process.run(argv, options);
        return {
          exitCode: ran.exitCode,
          stdout: ran.stdout,
          stderr: ran.stderr,
          isStdoutTruncated: ran.isStdoutTruncated,
        };
      },
    },
    ui: {
      toast: (text, options) => $.ui.toast(text, options),
      log: (text, options) => {
        if (options?.to === 'debug') {
          return $.ui.log(text, { to: 'debug' });
        }
        return $.ui.log(text);
      },
    },
    store: {
      get: (key) => $.store.get(key),
      set: (key, value) => $.store.set(key, value),
    },
    agent: {
      async spawn(input) {
        const spawned = await $.agent.spawn({
          prompt: input.prompt,
          description: input.description,
          subagentType: input.subagentType,
        });
        return { agentId: spawned.agentId };
      },
    },
    tool: {
      register: async (definition) => {
        await $.tool.register(definition);
      },
    },
    prompt: {
      suggest: (input) => $.prompt.suggest(input),
    },
  };
}

type EngineCache = {
  engines: Map<string, BraniacEngine>;
  autoTour: boolean;
};

async function engineFor(cache: EngineCache, $: EngineInterface): Promise<BraniacEngine> {
  const id = await $.session.id();
  let engine = cache.engines.get(id);
  const host = claudeHost($);
  if (!engine) {
    engine = createEngine(host, { autoTour: cache.autoTour });
    cache.engines.set(id, engine);
  } else {
    engine.setHost(host);
  }
  return engine;
}

export const register: Register = (on, options) => {
  const cache: EngineCache = {
    engines: new Map<string, BraniacEngine>(),
    autoTour: options.autoTour !== false,
  };

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      const engine = await engineFor(cache, $);
      engine.beginTurn();
    }
    return next(e);
  }).catch(($, e, next) => next(e));

  on('turn.complete', async ($, e, next) => {
    const result = await next(e);
    const engine = await engineFor(cache, $);
    await engine.completeTurn({ reason: e.reason, agentId: e.agentId, answer: e.answer });
    return result;
  }).catch(($, e, next) => next(e));

  on('agent.report', async ($, e, next) => {
    const engine = await engineFor(cache, $);
    if (engine.isBraniacAgent(e.agentId)) {
      return { consumed: 'Braniac handles this background subagent in the player.' };
    }
    return next(e);
  }).catch(($, e, next) => next(e));

  on('tool.run', { tool: 'Edit' }, async ($, e, next) => {
    const ran = await next(e);
    if (ran.deny === undefined && ran.isError !== true) {
      const engine = await engineFor(cache, $);
      engine.recordEdit(e.file_path);
    }
    return ran;
  }).catch(($, e, next) => next(e));

  on('tool.run', { tool: 'Write' }, async ($, e, next) => {
    const ran = await next(e);
    if (ran.deny === undefined && ran.isError !== true) {
      const engine = await engineFor(cache, $);
      engine.recordEdit(e.file_path);
    }
    return ran;
  }).catch(($, e, next) => next(e));

  on('session.start', async ($, e, next) => {
    const engine = await engineFor(cache, $);
    await engine.startSession();
    return next(e);
  });

  on('tool.run', { tool: 'mcp__braniac__start_tour' }, async ($, e, next) => {
    const engine = await engineFor(cache, $);
    return engine.runTool('start_tour', e, next.signal);
  }).catch(($, e, next) => next(e));

  on('tool.run', { tool: 'mcp__braniac__say' }, async ($, e) => {
    const engine = await engineFor(cache, $);
    return engine.runTool('say', e);
  }).catch(($, e, next) => next(e));

  on('tool.run', { tool: 'mcp__braniac__learner_profile' }, async ($) => {
    const engine = await engineFor(cache, $);
    return engine.runTool('learner_profile', {});
  }).catch(($, e, next) => next(e));

  on('tool.run', { tool: 'mcp__braniac__tour_position' }, async ($) => {
    const engine = await engineFor(cache, $);
    return engine.runTool('tour_position', {});
  }).catch(($, e, next) => next(e));

  on('tool.run', { tool: 'mcp__braniac__setup' }, async ($, e) => {
    const engine = await engineFor(cache, $);
    return engine.runTool('setup', e);
  }).catch(($, e, next) => next(e));
};
