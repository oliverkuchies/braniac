const assert = require('node:assert/strict');
const test = require('node:test');
const { pointsService } = require('../out/shared/pointsService.js');

function event(value, overrides = {}) {
  return { id: `e${value}`, kind: 'answer', value, at: 10, sessionId: 's', tourId: 't', ...overrides };
}

test('explains a missed answer without showing negative points', () => {
  assert.deepEqual(pointsService.answerReward('missed'), {
    points: 0,
    mood: 'sad',
    text: 'Not yet. The model answer below shows what you missed.',
  });
});

test('costs nothing for a missed answer', () => {
  assert.equal(pointsService.pointsForRating('missed'), 0);
});

test('names the current tier and the distance to the next', () => {
  assert.equal(pointsService.tierFor(0).label, 'Fresh Mind');
  assert.deepEqual(pointsService.tierFor(0).next, { label: 'Well-read', at: 25, remaining: 25, progress: 0 });
  assert.equal(pointsService.tierFor(24).label, 'Fresh Mind');
  assert.equal(pointsService.tierFor(25).label, 'Well-read');
  assert.equal(pointsService.tierFor(25).next.remaining, 35);
  assert.equal(pointsService.tierFor(120).label, 'Encyclopedic');
  assert.deepEqual(pointsService.tierFor(120).next, { label: 'Polyglot', at: 200, remaining: 80, progress: 0 });
});

test('keeps a next tier past the old top and goes on forever', () => {
  assert.equal(pointsService.tierFor(760).label, 'Oracle');
  assert.deepEqual(pointsService.tierFor(760).next, { label: 'Oracle II', at: 1020, remaining: 260, progress: 0 });
  assert.equal(pointsService.tierFor(1020).label, 'Oracle II');
  assert.equal(pointsService.tierFor(1020).next.label, 'Oracle III');
  assert.equal(pointsService.tierFor(1020).next.at, 1280);
  // Far past the named list, the ladder never runs out.
  assert.ok(pointsService.tierFor(100000).next);
});

test('measures progress between the current and next tier', () => {
  const progress = pointsService.tierFor(43).next.progress;
  assert.ok(progress > 0.5 && progress < 0.6);
});

test('summarises the tier and keeps the total floored at zero', () => {
  const view = pointsService.summary([event(-5), event(-5)], 10);
  assert.equal(view.total, 0);
  assert.equal(view.tier.label, 'Fresh Mind');
});

test('ignores penalties left in the ledger by older versions', () => {
  const view = pointsService.summary(
    [event(-5, { id: 'skip', kind: 'skip' }), event(-1, { id: 'miss', kind: 'miss' }), event(-1), event(3, { id: 'ok' })],
    10,
  );
  assert.equal(view.total, 3);
  assert.equal(view.week, 3);
});

test('keeps this quiz earnings floored at zero', () => {
  const view = pointsService.quizSummary([], [event(-5)], [event(-5)], 0);
  assert.equal(view.total, 0);
  assert.equal(view.earned, 0);
});

test('reports how much of the reviewed material was kept', () => {
  const items = [
    { attemptedAt: 5, lastRating: 'got-it' },
    { attemptedAt: 5, lastRating: 'shaky' },
    { attemptedAt: 5, lastRating: 'missed' },
    { lastRating: undefined },
  ];
  const view = pointsService.summary([], 10, items);
  assert.deepEqual(view.retention, { kept: 2, reviewed: 3, ratio: 2 / 3 });
});

test('ignores unreviewed items when reporting retention', () => {
  assert.equal(pointsService.summary([], 10, [{ lastRating: 'got-it' }]).retention, undefined);
});

test('picks the strongest topic with at least two reviewed items', () => {
  const items = [
    { attemptedAt: 1, lastRating: 'got-it', sectionKind: 'api' },
    { attemptedAt: 1, lastRating: 'missed', sectionKind: 'api' },
    { attemptedAt: 1, lastRating: 'got-it', sectionKind: 'api' },
    { attemptedAt: 1, lastRating: 'got-it', sectionKind: 'logic' },
    { attemptedAt: 1, lastRating: 'got-it', sectionKind: 'logic' },
    { attemptedAt: 1, lastRating: 'got-it', sectionKind: 'ui' },
  ];
  const view = pointsService.summary([], 10, items);
  assert.deepEqual(view.topic, { label: 'Logic', kept: 2, reviewed: 2 });
  assert.deepEqual(view.topics, [
    { label: 'Logic', kept: 2, reviewed: 2 },
    { label: 'API', kept: 2, reviewed: 3 },
  ]);
});

test('omits a topic until two answers exist for it', () => {
  const items = [{ attemptedAt: 1, lastRating: 'got-it', sectionKind: 'api' }];
  assert.equal(pointsService.summary([], 10, items).topic, undefined);
});
