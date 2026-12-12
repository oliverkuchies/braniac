const assert = require('node:assert/strict');
const test = require('node:test');

const { FRESH_TOUR_MS, freshTours, isFreshTour, takeFreshTour } = require('../out/shared/tourQueue.js');

const tour = (id, createdAt) => ({ id, createdAt });

test('a tour stops being fresh once the window has passed', () => {
  const now = 1_000_000;
  assert.equal(isFreshTour(tour('old', now - FRESH_TOUR_MS), now), false);
  assert.equal(isFreshTour(tour('new', now - FRESH_TOUR_MS + 1), now), true);
});

test('freshTours keeps only tours inside the window, in order', () => {
  const now = 1_000_000;
  const queue = [
    tour('stale', now - FRESH_TOUR_MS - 1),
    tour('first', now - 2_000),
    tour('second', now - 1_000),
  ];
  assert.deepEqual(
    freshTours(queue, now).map((entry) => entry.id),
    ['first', 'second'],
  );
});

test('takeFreshTour discards stale entries until it finds a fresh one', () => {
  const now = 1_000_000;
  const queue = [
    tour('stale', now - FRESH_TOUR_MS),
    tour('stale-too', now - FRESH_TOUR_MS - 5_000),
    tour('fresh', now - 1_000),
    tour('later', now - 500),
  ];
  assert.equal(takeFreshTour(queue, now).id, 'fresh');
  assert.deepEqual(
    queue.map((entry) => entry.id),
    ['later'],
  );
});

test('takeFreshTour empties a queue that holds only stale tours', () => {
  const now = 1_000_000;
  const queue = [tour('stale', now - FRESH_TOUR_MS - 1)];
  assert.equal(takeFreshTour(queue, now), undefined);
  assert.equal(queue.length, 0);
});
