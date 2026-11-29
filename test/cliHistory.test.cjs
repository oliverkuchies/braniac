const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const home = path.join(os.tmpdir(), `braniac-cli-history-${process.pid}-${Date.now()}`);
process.env.BRANIAC_HOME = home;

const { HistoryStore } = require('../out/cli/history.js');
const { historyView } = require('../out/shared/guideHtml.js');

const project = path.join(home, 'project');
const other = path.join(home, 'elsewhere');

async function write(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(value));
}

test('groups tours by session and cwd, and marks projects', async () => {
  const tour = (id, cwd, createdAt, title) => ({
    id,
    sessionId: 'session-one',
    title,
    cwd,
    createdAt,
    steps: [{ file: path.join(cwd, 'sample.ts'), line: 1, what: 'Does it.' }],
  });
  const sessions = path.join(home, 'sessions');
  await write(path.join(sessions, 'session-one', 'session.json'), {
    sessionId: 'session-one',
    cwd: project,
    title: 'Retry helper',
    startedAt: 10,
  });
  await write(path.join(sessions, 'session-one', 'tour.json'), tour('tour-2', project, 200, 'The latest tour'));
  await write(path.join(sessions, 'session-one', 'history', 'tour-1.json'), tour('tour-1', project, 100, 'First tour'));
  await write(path.join(sessions, 'session-one', 'history', 'tour-2.json'), tour('tour-2', project, 200, 'The latest tour'));
  await write(path.join(sessions, 'session-one', 'history', 'tour-1.qa.json'), [
    { id: 'q1', question: 'Why?', answer: 'Because.' },
    { id: 'q2', answer: 'An update.' },
  ]);
  await write(path.join(sessions, 'session-one', 'history', 'tour-2.qa.json'), []);

  await write(path.join(sessions, 'session-two', 'session.json'), {
    sessionId: 'session-two',
    cwd: other,
    title: 'Somewhere else',
    startedAt: 20,
  });
  await write(path.join(sessions, 'session-two', 'tour.json'), {
    ...tour('tour-3', other, 300, 'Away'),
    sessionId: 'session-two',
  });

  const history = new HistoryStore([project]);
  await history.refresh();

  assert.equal(history.sessions.length, 2);
  const mine = history.sessions.find((session) => session.sessionId === 'session-one');
  assert.ok(mine);
  assert.equal(mine.folder, 'project');
  assert.equal(mine.isInProject, true);
  assert.deepEqual(mine.tours.map((entry) => entry.id), ['tour-2', 'tour-1']);
  assert.equal(mine.tours[1].questionCount, 1);
  assert.equal(mine.title, 'Retry helper');

  const away = history.sessions.find((session) => session.sessionId === 'session-two');
  assert.ok(away);
  assert.equal(away.isInProject, false);
  assert.equal(away.folder, `${path.basename(home)}/elsewhere`);

  const projectView = historyView(history.sessions, 'project');
  assert.deepEqual(projectView.sessions.map((session) => session.sessionId), ['session-one']);
  assert.equal(projectView.otherCount, 1);
  assert.equal(historyView(history.sessions, 'all').sessions.length, 2);

  const opened = await history.open('session-one', 'tour-1');
  assert.ok(opened);
  assert.equal(opened.tour.id, 'tour-1');
  assert.equal(opened.exchanges.length, 2);
});

test.after(async () => {
  await fs.rm(home, { recursive: true, force: true });
});
