const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');

function loadActivitiesParser() {
  const file = path.join(__dirname, '..', 'claude-plugin', 'braniac', 'hooks', 'register.ts');
  const source = fs.readFileSync(file, 'utf8');
  const { code } = esbuild.transformSync(source, { loader: 'ts', format: 'cjs', target: 'node22' });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', code)(module, module.exports, require);
  return module.exports.toActivities;
}

const STEPS = [
  { file: '/repo/a.ts', line: 1, code: 'step 0', source: 'step 0 code' },
  { file: '/repo/a.ts', line: 2, code: 'step 1', source: 'step 1 code' },
  { file: '/repo/a.ts', line: 3, code: 'step 2', source: 'step 2 code' },
];

test('parses the flat activity shape Claude writes', () => {
  const toActivities = loadActivitiesParser();
  const activities = toActivities(
    [
      {
        kind: 'cloze',
        code: 'const uncached = names.filter((name) => ___);',
        answer: 'cached[name] === undefined',
        explain: "Only names the cache didn't return go to SSM.",
        concept: 'partial cache hit',
        step: 2,
      },
      {
        kind: 'what-breaks',
        change: 'Remove the guard, so every result is cached.',
        answer: 'An empty parameter is cached as null for 15 minutes.',
        explain: 'The guard makes empty values get asked for again.',
        concept: 'negative caching',
        step: 1,
      },
      {
        kind: 'cost-check',
        answer: 'time O(n), space O(n)',
        n: 'the number of names passed in',
        explain: 'One cache lookup per name, plus one round trip.',
        concept: 'complexity',
        step: 2,
      },
    ],
    STEPS,
  );

  assert.equal(activities.length, 3);
  assert.deepEqual(
    activities.map((activity) => activity.kind),
    ['cloze', 'what-breaks', 'cost-check'],
  );
  assert.equal(activities[0].prompt, 'Fill the gap.');
  assert.equal(activities[1].prompt, 'What breaks if this changes?');
  assert.equal(activities[2].prompt, 'What are the time and space costs?');
  assert.equal(activities[1].payload.code, 'step 1 code');
  assert.deepEqual(activities[2].payload, {
    code: 'step 2 code',
    answer: { time: 'O(n)', space: 'O(n)', n: 'the number of names passed in' },
  });
});

test('still accepts a nested payload and an explicit prompt', () => {
  const toActivities = loadActivitiesParser();
  const activities = toActivities(
    [
      {
        kind: 'cloze',
        prompt: 'Fill the guard.',
        explain: 'The guard returns early.',
        payload: { code: 'if (___) { return; }', answer: '!user' },
      },
    ],
    STEPS,
  );

  assert.equal(activities.length, 1);
  assert.equal(activities[0].prompt, 'Fill the guard.');
  assert.deepEqual(activities[0].payload, { code: 'if (___) { return; }', answer: '!user' });
});

test('drops activities it cannot verify', () => {
  const toActivities = loadActivitiesParser();
  const activities = toActivities(
    [
      { kind: 'cost-check', answer: 'linear then constant', explain: 'No time/space labels.' },
      { kind: 'what-breaks', change: 'Removed it.', explain: 'No answer.' },
      { kind: 'cloze', code: 'no marker', answer: 'x', explain: 'No blank.' },
      { kind: 'match', explain: 'Unknown kind.' },
      { explains: 'Missing kind and explain.' },
    ],
    STEPS,
  );

  assert.equal(activities.length, 0);
});

test('clamps an out-of-range step but keeps an activity with its own code', () => {
  const toActivities = loadActivitiesParser();
  const activities = toActivities(
    [
      {
        kind: 'what-breaks',
        step: 99,
        code: 'x();',
        change: 'Removed x.',
        answer: 'Nothing runs.',
        explain: 'x was the only call.',
      },
    ],
    STEPS,
  );

  assert.equal(activities.length, 1);
  assert.equal(activities[0].step, undefined);
  assert.equal(activities[0].payload.code, 'x();');
});

test('parses a sql-build activity with schema and clauses', () => {
  const toActivities = loadActivitiesParser();
  const activities = toActivities(
    [
      {
        kind: 'sql-build',
        prompt: 'Find each user name and their most recent order date',
        answer: 'SELECT u.name, MAX(o.created_at) FROM users u JOIN orders o ON o.user_id = u.id GROUP BY u.id, u.name',
        schema: [
          { table: 'users', columns: ['id', 'name'] },
          { table: 'orders', columns: ['id', 'user_id', 'created_at'] },
        ],
        clauses: [
          { term: 'SELECT', hint: 'columns' },
          { term: 'FROM', options: ['users u', 'orders o'] },
        ],
        explain: 'Joining orders picks out each latest order.',
        step: 1,
      },
    ],
    STEPS,
  );

  assert.equal(activities.length, 1);
  assert.equal(activities[0].kind, 'sql-build');
  assert.equal(activities[0].prompt, 'Find each user name and their most recent order date');
  assert.deepEqual(activities[0].payload, {
    answer: 'SELECT u.name, MAX(o.created_at) FROM users u JOIN orders o ON o.user_id = u.id GROUP BY u.id, u.name',
    schema: [
      { table: 'users', columns: ['id', 'name'] },
      { table: 'orders', columns: ['id', 'user_id', 'created_at'] },
    ],
    clauses: [{ term: 'SELECT' }, { term: 'FROM', options: ['users u', 'orders o'] }],
  });
});

test('drops a sql-build activity without an answer and defaults its prompt', () => {
  const toActivities = loadActivitiesParser();
  const dropped = toActivities(
    [{ kind: 'sql-build', explain: 'No query.', schema: [{ table: 'users', columns: ['id'] }] }],
    STEPS,
  );
  assert.equal(dropped.length, 0);

  const kept = toActivities([{ kind: 'sql-build', answer: 'SELECT 1', explain: 'One row.' }], STEPS);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].prompt, 'Build the query.');
  assert.deepEqual(kept[0].payload, { answer: 'SELECT 1' });
});
