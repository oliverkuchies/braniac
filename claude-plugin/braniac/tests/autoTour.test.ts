import type { On, SessionStartInput } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';

const SESSION: SessionStartInput = { surface: 'terminal', isInteractive: true, cwd: '/work' };
const PLUGIN_HOME = '/tmp/braniac-auto-tour-test';
const LINKED_FOLDER = '/work/repos/.worktrees/launcher';
const LINKED_FILE = `${LINKED_FOLDER}/src/ticket.ts`;
const STATUS_STDOUT = '?? src/ticket.ts\0';
const WORKTREE_STDOUT =
  'worktree /work\nHEAD abc\nbranch refs/heads/main\n\nworktree /work/repos/.worktrees/launcher\nHEAD def\nbranch refs/heads/chore/launchers\n\n';

type GitResult = { exitCode: number; stdout: string; isStdoutTruncated: false };

const ok = (stdout: string): GitResult => ({ exitCode: 0, stdout, isStdoutTruncated: false });

const engine = (on: On) => {
  on('session.start', ($, e) => ({ cwd: e.cwd }));
  on('session.id', () => ({ value: 'test-session' }));
  on('session.cwd', () => ({ value: '/work' }));
  on('tool.register', ($, e) => ({ value: { tool: e.name } }));
  on('turn.start', ($, e) => ({ turnId: e.turnId }));
  on('turn.complete', ($, e) => ({ text: e.answer }));
};

function argAfter(args: string[], flag: string): string {
  const index = args.indexOf(flag);
  if (index < 0) {
    return '';
  }
  return args[index + 1] ?? '';
}

function isRevParse(args: string[]): boolean {
  return args.includes('rev-parse') && args.includes('--show-toplevel');
}

function isWorktreeList(args: string[]): boolean {
  return args.includes('worktree') && args.includes('list');
}

function statusResult(folder: string, changed: boolean): GitResult {
  if (changed && folder === LINKED_FOLDER) {
    return ok(STATUS_STDOUT);
  }
  return ok('');
}

function hashResult(changed: boolean): GitResult {
  if (changed) {
    return ok('abc123\n');
  }
  return ok('');
}

function gitResponse(args: string[], changed: boolean): GitResult {
  const folder = argAfter(args, '-C');
  if (isRevParse(args)) {
    return ok('/work\n');
  }
  if (isWorktreeList(args)) {
    return ok(WORKTREE_STDOUT);
  }
  if (args.includes('status')) {
    return statusResult(folder, changed);
  }
  if (args.includes('hash-object')) {
    return hashResult(changed);
  }
  return ok('');
}

describe('auto tour', () => {
  test('includes files changed by shell commands in a linked git worktree', async ($, on) => {
    const clock = mock.clock(on, { now: 1_000 });
    mock.store(on);
    mock.env(on, { HOME: PLUGIN_HOME });

    let changed = false;
    engine(on);
    on('process.run', ($, e) => ({ value: gitResponse(e.argv, changed) }));

    on('fs.list', ($, e) => {
      if (e.path.endsWith('/windows')) {
        return { value: [{ name: 'window.json' }] };
      }
      return { deny: 'ENOENT' };
    });
    on('fs.read', ($, e) => {
      if (e.path.endsWith('/windows/window.json')) {
        return { value: JSON.stringify({ folders: ['/work'], at: 1_000 }) };
      }
      return { deny: 'ENOENT' };
    });
    on('fs.exists', ($, e) => ({ value: e.path === LINKED_FILE }));
    on('ui.log', () => ({ value: undefined }));
    on('ui.toast', () => ({ value: undefined }));
    const spawns: Record<string, unknown>[] = [];
    on('agent.spawn', ($, e) => {
      spawns.push(e as unknown as Record<string, unknown>);
      return { model: 'test-model', agentId: 'tour-agent' };
    });

    await $.session.start(SESSION);
    await $.turn.start({ text: 'change the launcher', turnId: 't1' } as never);
    await new Promise((resolve) => setTimeout(resolve, 10));
    changed = true;
    await $.turn.complete({ turnId: 't1', reason: 'answer', answer: '' } as never);
    await new Promise((resolve) => setTimeout(resolve, 5));
    clock.advance(400);
    await new Promise((resolve) => setTimeout(resolve, 5));

    expect(spawns).toHaveLength(1);
    expect(spawns[0]?.description).toBe('Braniac tour');
    expect(spawns[0]?.subagent_type).toBe('braniac:tour-writer');
    const prompt = String(spawns[0]?.prompt);
    expect(prompt).toContain('braniac:tour');
    expect(prompt).toContain('--auto repos/.worktrees/launcher/src/ticket.ts');
    expect(prompt).toContain('<developer-request>\nchange the launcher\n</developer-request>');
  });
});
