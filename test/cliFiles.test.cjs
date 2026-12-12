const assert = require('node:assert/strict');
const test = require('node:test');
const { findStepLine, languageOf, rangeCode, whereLabel } = require('../out/cli/files.js');

const step = { file: '/repo/sample.ts', line: 3, code: 'return await fn()', what: 'Runs.' };

test('finds the step line by its code, including after the file moved', () => {
  const exact = ['a', 'b', 'return await fn()'];
  assert.equal(findStepLine(exact, step), 2);

  const moved = ['a', 'b', 'c', 'd', 'return await fn()'];
  assert.equal(findStepLine(moved, step), 4);

  const missing = ['a', 'b', 'c', 'not it'];
  assert.equal(findStepLine(missing, step), 2);
});

test('clamps a step line to the file', () => {
  const lines = ['one', 'two'];
  assert.equal(findStepLine(lines, { ...step, line: 99, code: undefined }), 1);
  assert.equal(findStepLine(lines, { ...step, line: 0, code: undefined }), 0);
});

test('extracts a range and strips its common indentation', () => {
  const lines = ['    const a = 1', '      const b = 2', '    return a + b', 'tail'];
  assert.equal(rangeCode(lines, 0, 2), 'const a = 1\n  const b = 2\nreturn a + b');
  assert.equal(rangeCode(lines, 0, 99), '    const a = 1\n      const b = 2\n    return a + b\ntail');
});

test('maps file extensions to highlight languages', () => {
  assert.equal(languageOf('/repo/src/app.tsx'), 'typescript');
  assert.equal(languageOf('/repo/Dockerfile'), 'dockerfile');
  assert.equal(languageOf('/repo/unknown.xyz'), 'plaintext');
});

test('builds the editor-style where label', () => {
  assert.equal(whereLabel('/repo/sample.ts', 2, 4), 'sample.ts · lines 3–5');
  assert.equal(whereLabel('/repo/sample.ts', 2, 2), 'sample.ts · line 3');
});
