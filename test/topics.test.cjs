const assert = require('node:assert/strict');
const test = require('node:test');
const { LEVELS, TOPICS, levelLabel, quizSettingsOf, toProfile } = require('../out/shared/topics.js');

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

test('defaults quiz settings and keeps valid choices', () => {
  const defaults = toProfile({ level: 'mid', goals: ['types'] });
  assert.deepEqual(defaults.quiz, { enabled: true, questions: 3 });

  const chosen = toProfile({
    level: 'mid',
    goals: ['types'],
    quiz: { enabled: false, questions: 5 },
  });
  assert.deepEqual(chosen.quiz, { enabled: false, questions: 5 });
});

test('ignores invalid quiz settings instead of failing the profile', () => {
  const profile = toProfile({
    level: 'junior',
    goals: ['testing'],
    quiz: { enabled: 'yes', questions: 4 },
  });

  assert.deepEqual(profile.quiz, { enabled: true, questions: 3 });
  assert.deepEqual(quizSettingsOf(undefined), { enabled: true, questions: 3 });
  assert.equal(quizSettingsOf(profile).questions, 3);
});
