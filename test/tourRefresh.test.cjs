const assert = require('node:assert/strict');
const test = require('node:test');
const { refreshStep, refreshTourSteps } = require('../out/shared/tourRefresh.js');

function step(overrides = {}) {
  return {
    file: '/workspace/retry.ts',
    line: 2,
    endLine: 4,
    code: 'export function retry() {',
    source: 'export function retry() {\n  return 1;\n}',
    what: 'Retries one time.',
    ...overrides,
  };
}

test('re-anchors a step after lines were inserted above it', () => {
  const text = ['// header', '// another', 'export function retry() {', '  return 1;', '}'].join('\n');
  const next = refreshStep(step(), text);
  assert.ok(next);
  assert.equal(next.line, 3);
  assert.equal(next.endLine, 5);
  assert.equal(next.code, 'export function retry() {');
  assert.equal(next.source, 'export function retry() {\n  return 1;\n}');
  assert.equal(next.what, 'Retries one time.');
});

test('re-anchors when the first line was edited but a later line survived', () => {
  const text = ['export function retryWithBackoff() {', '  return 1;', '}'].join('\n');
  const next = refreshStep(step(), text);
  assert.ok(next);
  assert.equal(next.line, 1);
  assert.equal(next.endLine, 3);
  assert.equal(next.code, 'export function retryWithBackoff() {');
  assert.equal(next.source, text);
});

test('grows the block when lines were added inside it', () => {
  const text = [
    'export function retry() {',
    '  if (!ready) {',
    '    return 0;',
    '  }',
    '  return 1;',
    '}',
  ].join('\n');
  const next = refreshStep(step(), text);
  assert.ok(next);
  assert.equal(next.line, 1);
  assert.equal(next.endLine, 6);
  assert.equal(next.source, text);
});

test('returns undefined when the file does not contain the step', () => {
  assert.equal(refreshStep(step(), 'const unrelated = true;\n'), undefined);
});

test('does not rewrite a step that still matches the file', () => {
  const text = ['// x', ...step().source.split('\n')].join('\n');
  assert.equal(refreshStep(step(), text), undefined);
});

test('updates every step for the edited file and leaves other files alone', () => {
  const other = step({ file: '/workspace/other.ts', line: 10, code: 'other()', source: 'other()' });
  const text = ['// moved', '// again', 'export function retry() {', '  return 1;', '}'].join('\n');
  const result = refreshTourSteps([step(), other], '/workspace/retry.ts', text);
  assert.equal(result.changed, true);
  assert.equal(result.steps[0].line, 3);
  assert.equal(result.steps[1], other);
});

test('reports no change when every step still matches', () => {
  const original = step();
  const text = ['// x', ...original.source.split('\n')].join('\n');
  const result = refreshTourSteps([original], original.file, text);
  assert.equal(result.changed, false);
  assert.equal(result.steps[0], original);
});
