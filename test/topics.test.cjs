const assert = require('node:assert/strict');
const test = require('node:test');
const { LEVELS, TOPICS, levelLabel, toProfile } = require('../out/shared/topics.js');

test('normalises goals into the canonical topic order', () => {
  const profile = toProfile({ level: 'mid', goals: ['async', 'types'], updatedAt: 1 });

  assert.deepEqual(profile.goals.map((goal) => goal.id), ['types', 'async']);
  assert.equal(profile.focus, undefined);
});

test('rejects a profile without a valid level', () => {
  assert.equal(toProfile({ level: 'expert', goals: ['types'] }), undefined);
});

test('requires at least one topic or a goal in the developer’s words', () => {
  assert.equal(toProfile({ level: 'junior', goals: [] }), undefined);
  assert.notEqual(toProfile({ level: 'junior', goals: [], focus: 'Learn NestJS' }), undefined);
});

test('keeps the level and topic definitions in one place', () => {
  assert.equal(LEVELS.length, 4);
  assert.ok(TOPICS.some((topic) => topic.id === 'data'));
  assert.equal(levelLabel('senior'), 'Senior');
});
