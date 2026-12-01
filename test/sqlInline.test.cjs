const assert = require('node:assert/strict');
const test = require('node:test');
const { renderMarkdown } = require('../out/shared/browserMarkdown.js');
const { markInlineSqlHtml, sqlInlineText } = require('../out/shared/sqlInline.js');

test('marks inline SQL fragments with the sql: prefix', async () => {
  const html = await renderMarkdown('Keep only `sql:WHERE id = 1` rows.');

  assert.match(html, /<code class="language-sql">WHERE id = 1<\/code>/);
  assert.doesNotMatch(html, /sql:/);
});

test('leaves ordinary inline code alone', async () => {
  const html = await renderMarkdown('The `index` and `count` fields.');

  assert.match(html, /<code>index<\/code>/);
  assert.match(html, /<code>count<\/code>/);
  assert.doesNotMatch(html, /language-sql/);
});

test('reads the marker and rewrites rendered inline code', () => {
  assert.equal(sqlInlineText('sql:WHERE id = 1'), 'WHERE id = 1');
  assert.equal(sqlInlineText('sql: SELECT 1'), 'SELECT 1');
  assert.equal(sqlInlineText('index'), undefined);

  assert.equal(
    markInlineSqlHtml('<p>Use <code>sql:WHERE id = 1</code></p>'),
    '<p>Use <code class="language-sql">WHERE id = 1</code></p>',
  );
  assert.equal(markInlineSqlHtml('<p><code>index</code></p>'), '<p><code>index</code></p>');
});
