import type { On, SessionStartInput } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';

const SESSION: SessionStartInput = { surface: 'terminal', isInteractive: true, cwd: '/work' };
const WORK_FILE = '/work/retry.ts';
const HOME = '/tmp/braniac-subagent-test';
const SESSION_DIR = `${HOME}/.braniac/sessions/test-session`;
const QUESTION_FILE = `${SESSION_DIR}/question.json`;
const WINDOW_FILE = `${HOME}/.braniac/windows/window.json`;
const QUESTION_TEXT = 'What does retry do?';
const QUESTION = { id: 'question-1', question: QUESTION_TEXT, file: WORK_FILE, line: 1 };
const TEST_MODEL = 'test-model';
const PROMPT_SUGGEST = 'prompt.suggest' as const;
const AGENT_SPAWN = 'agent.spawn' as const;
const TURN_REQUEST = 'Make retry give up sooner';
const PLUGIN_PROVIDER = { plugin: 'braniac', tier: 'user' } as const;
const TOUR_AGENT = 'braniac:tour-writer';
const ANSWER_AGENT = 'braniac:answerer';

const engine = (on: On) => {
  on('session.start', ($, e) => ({ cwd: e.cwd }));
  on('session.id', () => ({ value: 'test-session' }));
  on('session.cwd', () => ({ value: '/work' }));
  on('tool.register', ($, e) => ({ value: { tool: e.name } }));
};

describe('background subagents', () => {
  test('a player question spawns a subagent instead of blocking the active session', async ($, on) => {
    const clock = mock.clock(on);
    mock.store(on);
    mock.env(on, { HOME });
    engine(on);
    on(PROMPT_SUGGEST, () => ({ isShown: true }));
    on('ui.toast', () => ({ value: undefined }));

    const spawns: Record<string, unknown>[] = [];
    let submitted = 0;
    on(AGENT_SPAWN, ($, e) => {
      spawns.push(e as unknown as Record<string, unknown>);
      return { model: TEST_MODEL, agentId: 'question-agent' };
    });
    on('prompt.submit', ($, e) => {
      submitted += 1;
      return { text: e.text };
    });

    const files = new Map<string, string>();
    let hasQuestion = false;
    on('fs.write', ($, e) => {
      files.set(e.path, e.text);
      return { value: undefined };
    });
    on('fs.read', ($, e) => {
      const path = String(e.path);
      if (files.has(path)) {
        return { value: String(files.get(path)) };
      }
      if (hasQuestion && path === QUESTION_FILE) {
        return { value: JSON.stringify(QUESTION) };
      }
      return { deny: 'ENOENT' };
    });

    await $.session.start(SESSION);
    hasQuestion = true;
    await clock.advance(1000);
    await clock.advance(300);
    await clock.settle();

    expect(submitted).toBe(0);
    expect(spawns).toHaveLength(1);
    expect(spawns[0]?.description).toBe('Braniac question');
    expect(spawns[0]?.subagent_type).toBe(ANSWER_AGENT);
    expect(String(spawns[0]?.prompt)).toContain(QUESTION_TEXT);
    expect(String(spawns[0]?.prompt)).toContain('mcp__braniac__say');
  });

  test('an automatic tour spawns a background tour subagent', async ($, on) => {
    mock.store(on);
    mock.env(on, { HOME });
    engine(on);
    on(PROMPT_SUGGEST, () => ({ isShown: true }));
    mock.clock(on);
    on('ui.toast', () => ({ value: undefined }));

    const spawns: Record<string, unknown>[] = [];
    on(AGENT_SPAWN, ($, e) => {
      spawns.push(e as unknown as Record<string, unknown>);
      return { model: TEST_MODEL, agentId: 'tour-agent' };
    });
    on('tool.run', () => ({ result: 'ok', text: 'ok' }));
    on('turn.complete', ($, e) => ({ text: e.answer ?? '' }));
    let commands = 0;
    on('command.run', () => {
      commands += 1;
      return { text: 'command should not run' };
    });
    on('fs.exists', ($, e) => ({ value: e.path === WORK_FILE }));
    on('fs.list', ($, e) => {
      if (String(e.path).endsWith('/windows')) {
        return {
          value: [{ name: 'window.json', kind: 'file', size: 0, mtimeMs: 0, isLink: false }] as const,
        };
      }
      return { value: [] };
    });
    on('fs.read', ($, e) => {
      if (String(e.path) === WINDOW_FILE) {
        return { value: JSON.stringify({ folders: ['/work'], at: 0 }) };
      }
      return { deny: 'ENOENT' };
    });

    on('turn.start', ($, e) => ({ turnId: e.turnId }));

    await $.session.start(SESSION);
    await $.turn.start({ text: TURN_REQUEST, turnId: 'turn-1' } as never);
    await $.tool.run({ tool: 'Edit', file_path: WORK_FILE } as never);
    await $.turn.complete({
      answer: 'Done.',
      turnId: 'turn-1',
      durationMs: 1,
      isAborted: false,
      reason: 'answer',
    });

    expect(commands).toBe(0);
    expect(spawns).toHaveLength(1);
    expect(spawns[0]?.description).toBe('Braniac tour');
    expect(spawns[0]?.subagent_type).toBe(TOUR_AGENT);
    const prompt = String(spawns[0]?.prompt);
    expect(prompt).toContain('braniac:tour');
    expect(prompt).toContain('--auto retry.ts');
    expect(prompt).toContain(`<developer-request>\n${TURN_REQUEST}\n</developer-request>`);
    expect(prompt).toContain('<claude-reply>\nDone.\n</claude-reply>');
  });

  test('keeps the Braniac agents out of the agent types offered to the model', async ($, on) => {
    mock.store(on);
    mock.env(on, { HOME });
    engine(on);
    on(PROMPT_SUGGEST, () => ({ isShown: true }));
    mock.clock(on);
    on('agent.offer', () => ({ isOffered: true }));

    await $.session.start(SESSION);
    const offered = async (agent: string) => {
      const result = await $.agent.offer({ agent, description: '', source: 'plugin', provider: PLUGIN_PROVIDER });
      return result.isOffered;
    };

    expect(await offered(TOUR_AGENT)).toBe(false);
    expect(await offered(ANSWER_AGENT)).toBe(false);
    expect(await offered('Explore')).toBe(true);
  });
});
