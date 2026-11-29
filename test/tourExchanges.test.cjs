const assert = require('node:assert/strict');
const test = require('node:test');
const { TourExchanges } = require('../out/shared/tourExchanges.js');

test('attaches an answer to the pending question', () => {
  const store = new TourExchanges(() => {});
  store.add({ id: 'q1', question: 'Why?', file: 'f.ts', line: 1, isPending: true, isStale: false });

  const attached = store.answer(
    {
      id: 'a1',
      text: 'Because.',
      file: 'f.ts',
      line: 2,
      glossary: [{ term: 'lock', definition: 'A guard.' }],
      at: 1,
    },
    { file: 'fallback.ts' },
  );

  assert.equal(attached.exchange.id, 'q1');
  assert.equal(attached.exchange.answer, 'Because.');
  assert.equal(attached.exchange.isPending, false);
  assert.equal(attached.exchange.isStale, false);
  store.dispose();
});

test('keeps an answer without a question as an update', () => {
  const store = new TourExchanges(() => {});
  store.add({ id: 'q1', question: 'Why?', file: 'f.ts', line: 1, isPending: true, isStale: false });
  store.answer({ id: 'a1', text: 'Because.', at: 1 }, {});
  const note = store.answer({ id: 'a2', text: 'Correction.', file: 'other.ts', line: 3, at: 2 }, {});

  assert.equal(note.exchange.question, undefined);
  assert.equal(store.all.length, 2);
  assert.deepEqual(
    store.saved().map((exchange) => ({ id: exchange.id, question: exchange.question, answer: exchange.answer })),
    [
      { id: 'q1', question: 'Why?', answer: 'Because.' },
      { id: 'a2', question: undefined, answer: 'Correction.' },
    ],
  );
  store.dispose();
});

test('merges glossaries in tour-first order', () => {
  const store = new TourExchanges(() => {});
  store.add({ id: 'q1', question: 'Why?', isPending: true, isStale: false });
  store.answer({ id: 'a1', text: 'Because.', glossary: [{ term: 'lock', definition: 'A guard.' }], at: 1 }, {});

  assert.deepEqual(store.glossary([{ term: 'index', definition: 'A lookup.' }]), [
    { term: 'index', definition: 'A lookup.' },
    { term: 'lock', definition: 'A guard.' },
  ]);
  store.dispose();
});

test("routes an answer for a non-active tour to that tour's buffer", () => {
  const store = new TourExchanges(() => {});

  store.select('session-a', 'tour-a');
  store.add({ id: 'qa', question: 'Why async?', file: 'a.ts', line: 1, isPending: true, isStale: false });

  store.select('session-b', 'tour-b');
  store.replace([]);

  const attached = store.answer(
    { id: 'aa', text: 'Concurrency.', file: 'a.ts', line: 1, at: 2 },
    { file: 'b.ts' },
    'session-a',
  );

  assert.equal(attached.sessionId, 'session-a');
  assert.equal(attached.tourId, 'tour-a');
  assert.equal(attached.exchange.id, 'qa');
  assert.equal(attached.exchange.answer, 'Concurrency.');

  assert.equal(store.all.length, 0);
  assert.deepEqual(
    store.savedFor('session-a', 'tour-a').map((exchange) => ({ id: exchange.id, answer: exchange.answer })),
    [{ id: 'qa', answer: 'Concurrency.' }],
  );
  store.dispose();
});

test("routes a same-session answer to the tour with the pending question", () => {
  const store = new TourExchanges(() => {});

  store.select('session-a', 'tour-a');
  store.add({ id: 'q1', question: 'Why?', file: 'a.ts', line: 1, isPending: true, isStale: false });
  store.select('session-a', 'tour-b');
  store.replace([]);

  const attached = store.answer({ id: 'a1', text: 'Because.', at: 1 }, {}, 'session-a');

  assert.equal(attached.tourId, 'tour-a');
  assert.equal(attached.exchange.id, 'q1');
  store.dispose();
});
