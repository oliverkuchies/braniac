const assert = require('node:assert/strict');
const test = require('node:test');
const { TourExchanges } = require('../out/shared/tourExchanges.js');

test('attaches an answer to the pending question', () => {
  const store = new TourExchanges(() => {});
  store.add({ id: 'q1', question: 'Why?', file: 'f.ts', line: 1, isPending: true, isStale: false });

  const answered = store.answer(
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

  assert.equal(answered.id, 'q1');
  assert.equal(answered.answer, 'Because.');
  assert.equal(answered.isPending, false);
  assert.equal(answered.isStale, false);
  store.dispose();
});

test('keeps an answer without a question as an update', () => {
  const store = new TourExchanges(() => {});
  store.add({ id: 'q1', question: 'Why?', file: 'f.ts', line: 1, isPending: true, isStale: false });
  store.answer({ id: 'a1', text: 'Because.', at: 1 }, {});
  const note = store.answer({ id: 'a2', text: 'Correction.', file: 'other.ts', line: 3, at: 2 }, {});

  assert.equal(note.question, undefined);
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
