import type { On, SessionStartInput } from 'claude-code';
import { describe, expect, mock, test } from 'claude-code/testing';

const SESSION: SessionStartInput = { surface: 'terminal', isInteractive: true, cwd: '/work' };
const WORK_FILE = '/work/retry.ts';
const PLUGIN_HOME = '/tmp/braniac-plugin-test';
const RECALL_WHY = 'You want to get fluent in retries.';
const SESSION_TOUR_ID = 'session:tour:0';

const engine = (on: On) => {
  on('session.start', ($, e) => ({ cwd: e.cwd }));
  on('session.id', () => ({ value: 'test-session' }));
  on('session.cwd', () => ({ value: '/work' }));
  on('tool.register', ($, e) => ({ value: { tool: e.name } }));
};

const capture = (on: On) => {
  const writes: unknown[] = [];
  let tourId: string | undefined;
  on('fs.write', ($, e) => {
    writes.push(e);
    const match = JSON.stringify(e).match(/"tour-\d+"/);
    if (match) {
      tourId = match[0].slice(1, -1);
    }
    return { value: undefined };
  });
  on('fs.read', ($, e) => {
    if (tourId && JSON.stringify(e).includes('position.json')) {
      return { value: JSON.stringify({ tourId, step: 1, total: 1 }) };
    }
    return { deny: 'ENOENT' };
  });
  return writes;
};

async function play(clock: { advance: (ms: number) => void }, call: Promise<unknown>): Promise<unknown> {
  const pending = call;
  for (let i = 0; i < 40; i++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
    clock.advance(300);
  }
  return pending;
}

const TOUR = {
  title: 'Retry tour',
  sections: [
    {
      title: 'Logic',
      steps: [{ file: WORK_FILE, line: 1, what: 'Retries the upload.' }],
    },
  ],
};

describe('start_tour', () => {
  test('writes the continues flag into the tour the players read', async ($, on) => {
    const clock = mock.clock(on);
    mock.store(on);
    mock.env(on, { HOME: PLUGIN_HOME });

    engine(on);
    on('ui.toast', () => ({ value: undefined }));
    const writes = capture(on);

    await $.session.start(SESSION);
    await play(
      clock,
      $.tool.call({ tool: 'mcp__braniac__start_tour', ...TOUR, title: 'Continues the tour', continues: true }),
    );

    const tour = writes
      .map((write) => (write as { text?: string }).text)
      .find((text) => typeof text === 'string' && text.includes('"continues":true'));
    expect(tour).toBeDefined();
  });

  test('leaves the flag out when Claude does not make the call', async ($, on) => {
    const clock = mock.clock(on);
    mock.store(on);
    mock.env(on, { HOME: PLUGIN_HOME });

    engine(on);
    on('ui.toast', () => ({ value: undefined }));
    const writes = capture(on);

    await $.session.start(SESSION);
    await play(clock, $.tool.call({ tool: 'mcp__braniac__start_tour', ...TOUR, title: 'A separate tour' }));

    const tour = writes
      .map((write) => (write as { text?: string }).text)
      .find((text) => typeof text === 'string' && text.includes('"title":"A separate tour"'));
    expect(tour).toBeDefined();
    expect(tour).not.toContain('"continues"');
  });

  test('keeps a spare recall question and its why line', async ($, on) => {
    const clock = mock.clock(on);
    mock.store(on);
    mock.env(on, { HOME: PLUGIN_HOME });

    engine(on);
    on('ui.toast', () => ({ value: undefined }));
    const writes = capture(on);
    const recall = Array.from({ length: 7 }, (_, index) => {
      const entry = {
        question: `Question ${index + 1}?`,
        answer: `Answer ${index + 1}.`,
        step: 0,
      };
      if (index === 0) {
        return { ...entry, why: RECALL_WHY };
      }
      return entry;
    });

    await $.session.start(SESSION);
    await play(clock, $.tool.call({ tool: 'mcp__braniac__start_tour', ...TOUR, title: 'Quiz tour', recall }));

    const text = writes
      .map((write) => (write as { text?: string }).text)
      .find((value) => typeof value === 'string' && value.includes('"title":"Quiz tour"'));
    expect(text).toBeDefined();
    const tour = JSON.parse(String(text)) as { recall: { question: string; why?: string }[] };
    expect(tour.recall).toHaveLength(6);
    expect(tour.recall[0].why).toBe(RECALL_WHY);
    expect(tour.recall[1].why).toBeUndefined();
  });

  test('say passes a close verdict through to the players', async ($, on) => {
    mock.clock(on);
    mock.store(on);
    mock.env(on, { HOME: PLUGIN_HOME });

    engine(on);
    on('ui.toast', () => ({ value: undefined }));
    const writes = capture(on);

    await $.session.start(SESSION);
    await $.tool.call({
      tool: 'mcp__braniac__say',
      text: 'Right idea; which status code?',
      activity: { id: SESSION_TOUR_ID, verdict: 'close' },
    });

    const answer = writes
      .map((write) => write as { path?: string; text?: string })
      .find((write) => String(write.path).endsWith('answer.json'));
    expect(answer).toBeDefined();
    expect(JSON.parse(String(answer?.text)).activity).toEqual({ id: SESSION_TOUR_ID, verdict: 'close' });
  });

  test('tour_position reports the playing tour from another session', async ($, on) => {
    mock.clock(on);
    mock.store(on);
    mock.env(on, { HOME: PLUGIN_HOME });

    engine(on);
    on('ui.toast', () => ({ value: undefined }));
    on('fs.list', () => ({ value: [{ name: 'old-session' }] }));
    on('fs.read', ($, e) => {
      const path = String(e.path);
      if (path.endsWith('/sessions/old-session/position.json')) {
        return { value: JSON.stringify({ tourId: 'tour-old', step: 1, total: 1, updatedAt: 10 }) };
      }
      if (path.endsWith('/sessions/old-session/tour.json')) {
        return {
          value: JSON.stringify({
            id: 'tour-old',
            title: 'Old tour',
            overview: 'Retries uploads.',
            steps: [{ file: WORK_FILE, line: 1, what: 'Retries.' }],
          }),
        };
      }
      return { deny: 'ENOENT' };
    });

    await $.session.start(SESSION);
    const result = await $.tool.call({ tool: 'mcp__braniac__tour_position' });
    const playing = JSON.parse(String(result.result));

    expect(playing.tourId).toBe('tour-old');
    expect(playing.tourTitle).toBe('Old tour');
    expect(playing.files).toEqual([WORK_FILE]);
  });
});
