const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function freshPlayer() {
  for (const key of Object.keys(require.cache)) {
    if (key.includes('/out/cli/') || key.includes('/out/shared/')) {
      delete require.cache[key];
    }
  }
  return require('../out/cli/player.js').Player;
}

async function waitFor(probe, description, timeout = 5000) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = await probe();
    if (value) {
      return value;
    }
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for ${description}`);
    }
    await delay(50);
  }
}

function makeTour(workspace) {
  return {
    id: 'tour-cli',
    sessionId: 'session-cli',
    title: 'CLI retry tour',
    cwd: workspace,
    createdAt: Date.now(),
    steps: [
      {
        file: path.join(workspace, 'retry.ts'),
        line: 1,
        endLine: 3,
        code: 'for (;;) {}',
        what: 'Retries.',
      },
    ],
    recall: [
      {
        question: 'What happens after the last attempt?',
        answer: 'It throws the final error.',
        concept: 'retry budget',
        step: 0,
      },
    ],
  };
}

test('the CLI player skips the quiz when the profile turns it off', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'braniac-cli-player-'));
  const home = path.join(root, 'home');
  const workspace = path.join(root, 'workspace');
  await fs.mkdir(path.join(home, 'sessions', 'session-cli'), { recursive: true });
  await fs.mkdir(workspace, { recursive: true });
  await fs.writeFile(
    path.join(home, 'profile.json'),
    JSON.stringify({
      version: 1,
      level: 'mid',
      goals: [{ id: 'testing', label: 'Testing' }],
      quiz: { enabled: false, questions: 3 },
      updatedAt: Date.now(),
    }),
  );
  process.env.BRANIAC_HOME = home;

  const Player = freshPlayer();
  const player = new Player({ folders: [workspace], onChange: () => undefined });
  try {
    await player.start();
    const tour = makeTour(workspace);
    await fs.writeFile(path.join(home, 'sessions', 'session-cli', 'tour.json'), JSON.stringify(tour));

    await waitFor(async () => (await player.state()).tour, 'the CLI player to pick up the tour');
    await player.next();

    const state = await player.state();
    assert.equal(state.recall, undefined);
    assert.equal(state.tour, undefined);
  } finally {
    player.dispose();
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('the CLI player runs activities', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'braniac-cli-activities-'));
  const home = path.join(root, 'home');
  const workspace = path.join(root, 'workspace');
  await fs.mkdir(path.join(home, 'sessions', 'session-cli'), { recursive: true });
  await fs.mkdir(workspace, { recursive: true });
  process.env.BRANIAC_HOME = home;

  const Player = freshPlayer();
  const player = new Player({ folders: [workspace], onChange: () => undefined });
  try {
    await player.start();
    const tour = {
      ...makeTour(workspace),
      id: 'tour-activity',
      activities: [
        {
          id: 'flow',
          kind: 'order-flow',
          prompt: 'Put the retry flow in order.',
          explain: 'Validate runs before the write.',
          step: 0,
          payload: {
            nodes: [
              { id: 'a', label: 'validate' },
              { id: 'b', label: 'write' },
            ],
            edges: [['a', 'b']],
            answer: ['a', 'b'],
          },
        },
        {
          id: 'gap',
          kind: 'cloze',
          prompt: 'Fill the guard.',
          explain: 'The guard returns early.',
          step: 0,
          payload: { code: 'if (___) { return; }', answer: '!user' },
        },
        {
          id: 'cost',
          kind: 'cost-check',
          prompt: 'Name the cost.',
          explain: 'One pass over the orders.',
          step: 0,
          payload: { code: 'for (;;) {}', answer: { time: 'O(n)', space: 'O(1)' } },
        },
      ],
    };
    await fs.writeFile(path.join(home, 'sessions', 'session-cli', 'tour.json'), JSON.stringify(tour));

    await waitFor(async () => (await player.state()).tour, 'the CLI player to pick up the tour');
    await player.next();

    const recall = (await player.state()).recall;
    assert.equal(recall.active, true);
    assert.equal(recall.activities.length, 2);
    assert.equal(recall.items.length, 1);
    assert.equal(recall.activities[0].kind, 'order-flow');
    assert.equal(recall.activities[1].kind, 'cloze');
    assert.notDeepEqual(recall.activities[0].payload.start, recall.activities[0].payload.answer);

    const activity = recall.activities[0];
    await player.recordActivity(activity.recallId, 'a,b', 'got-it');
    const after = (await player.state()).recall;
    assert.equal(after.activities[0].lastRating, 'got-it');

    const learning = JSON.parse(await fs.readFile(path.join(home, 'learning.json'), 'utf8'));
    assert.equal(learning.items[activity.recallId].kind, 'activity');
  } finally {
    player.dispose();
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('the CLI player checks a free-text answer with Claude and retries', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'braniac-cli-check-'));
  const home = path.join(root, 'home');
  const workspace = path.join(root, 'workspace');
  await fs.mkdir(path.join(home, 'sessions', 'session-cli'), { recursive: true });
  await fs.mkdir(workspace, { recursive: true });
  process.env.BRANIAC_HOME = home;

  const Player = freshPlayer();
  const player = new Player({ folders: [workspace], onChange: () => undefined });
  try {
    await player.start();
    const tour = {
      ...makeTour(workspace),
      id: 'tour-check',
      activities: [
        {
          id: 'break',
          kind: 'what-breaks',
          prompt: 'What breaks if the cap goes?',
          explain: 'It retries forever.',
          concept: 'termination',
          step: 0,
          payload: {
            code: 'for (let attempt = 0; attempt < maxAttempts; attempt += 1) {}',
            change: 'Removed the attempt limit.',
            answer: 'It loops forever.',
          },
        },
      ],
    };
    const questionPath = path.join(home, 'sessions', 'session-cli', 'question.json');
    const answerPath = path.join(home, 'sessions', 'session-cli', 'answer.json');
    await fs.writeFile(path.join(home, 'sessions', 'session-cli', 'tour.json'), JSON.stringify(tour));

    await waitFor(async () => (await player.state()).tour, 'the CLI player to pick up the tour');
    await player.next();
    const activity = (await player.state()).recall.activities[0];
    assert.equal(activity.kind, 'what-breaks');
    assert.equal(activity.feedback, undefined);

    await player.checkActivity(activity.recallId, 'It returns null.');
    const first = JSON.parse(await fs.readFile(questionPath, 'utf8'));
    assert.equal(first.activity.id, activity.recallId);
    assert.equal(first.activity.kind, 'what-breaks');
    assert.equal(first.activity.response, 'It returns null.');
    assert.equal(first.activity.model, 'It loops forever.');
    assert.equal(first.activity.why, 'It retries forever.');
    assert.equal(first.activity.attempt, 1);

    await fs.writeFile(
      answerPath,
      JSON.stringify({
        id: 'answer-1',
        text: 'Not quite. It keeps retrying until the process stops.',
        activity: { id: activity.recallId, verdict: 'retry' },
        at: Date.now(),
      }),
    );
    const retried = await waitFor(async () => {
      const current = (await player.state()).recall?.activities?.[0];
      return current?.feedback?.text ? current : undefined;
    }, 'retry feedback');
    assert.equal(retried.feedback.verdict, 'retry');
    assert.equal(retried.lastRating, undefined);

    await player.checkActivity(activity.recallId, 'It retries forever.');
    const second = JSON.parse(await fs.readFile(questionPath, 'utf8'));
    assert.equal(second.activity.attempt, 2);

    await fs.writeFile(
      answerPath,
      JSON.stringify({
        id: 'answer-2',
        text: 'Correct: it never stops.',
        activity: { id: activity.recallId, verdict: 'correct' },
        at: Date.now(),
      }),
    );
    const done = await waitFor(async () => {
      const current = (await player.state()).recall?.activities?.[0];
      return current?.lastRating ? current : undefined;
    }, 'correct feedback');
    assert.equal(done.feedback.verdict, 'correct');
    assert.equal(done.lastRating, 'shaky');

    const learning = await waitFor(async () => {
      try {
        const value = JSON.parse(await fs.readFile(path.join(home, 'learning.json'), 'utf8'));
        return value.items?.[activity.recallId]?.lastRating === 'shaky' ? value : undefined;
      } catch {
        return undefined;
      }
    }, 'the activity rating to reach the learning file');
    assert.equal(learning.items[activity.recallId].lastRating, 'shaky');
    assert.equal(learning.items[activity.recallId].attempts, 1);
  } finally {
    player.dispose();
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('the CLI player starts recall and records Braniac’s verdict', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'braniac-cli-player-'));
  const home = path.join(root, 'home');
  const workspace = path.join(root, 'workspace');
  await fs.mkdir(path.join(home, 'sessions', 'session-cli'), { recursive: true });
  await fs.mkdir(workspace, { recursive: true });
  process.env.BRANIAC_HOME = home;

  const Player = freshPlayer();
  const player = new Player({ folders: [workspace], onChange: () => undefined });
  try {
    await player.start();
    const tour = makeTour(workspace);
    await fs.writeFile(path.join(home, 'sessions', 'session-cli', 'tour.json'), JSON.stringify(tour));

    const started = await waitFor(async () => (await player.state()).tour, 'the CLI player to pick up the tour');
    assert.equal(started.id, tour.id);

    await player.next();
    const recall = (await player.state()).recall;
    assert.equal(recall.active, true);
    assert.equal(recall.mode, 'tour');
    assert.equal(recall.items[0].question, 'What happens after the last attempt?');
    assert.equal(recall.items[0].concept, 'retry budget');

    const id = recall.items[0].id;
    const answer = 'It stops and throws the last error.';
    await player.checkActivity(id, answer);
    const question = JSON.parse(
      await fs.readFile(path.join(home, 'sessions', 'session-cli', 'question.json'), 'utf8'),
    );
    assert.equal(question.activity.kind, 'recall');
    assert.equal(question.activity.response, answer);
    assert.equal(question.activity.model, 'It throws the final error.');

    await fs.writeFile(
      path.join(home, 'sessions', 'session-cli', 'answer.json'),
      JSON.stringify({
        id: 'answer-recall',
        text: 'Correct: the last error is thrown.',
        activity: { id, verdict: 'correct' },
        at: Date.now(),
      }),
    );
    const done = await waitFor(async () => {
      const item = (await player.state()).recall?.items?.[0];
      return item?.lastRating ? item : undefined;
    }, 'the recall verdict');
    assert.equal(done.lastRating, 'got-it');

    const learning = await waitFor(async () => {
      try {
        const value = JSON.parse(await fs.readFile(path.join(home, 'learning.json'), 'utf8'));
        return value.items?.[id]?.lastRating ? value : undefined;
      } catch {
        return undefined;
      }
    }, 'the learning file');
    assert.equal(learning.items[id].lastRating, 'got-it');
    assert.equal(learning.items[id].attempts, 1);
  } finally {
    player.dispose();
    await fs.rm(root, { recursive: true, force: true });
  }
});
