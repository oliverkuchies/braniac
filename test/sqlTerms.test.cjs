const assert = require('node:assert/strict');
const test = require('node:test');
const { splitSqlClauses, sqlClausesOf, SQL_CLAUSE_KEYWORDS } = require('../out/shared/sqlTerms.js');

test('derives SELECT-query clauses in the order they appear', () => {
  const clauses = sqlClausesOf(
    'SELECT u.name, MAX(o.created_at) AS recent\nFROM users u\nJOIN orders o ON o.user_id = u.id\nGROUP BY u.id, u.name\nORDER BY recent DESC',
  );
  assert.deepEqual(
    clauses.map((clause) => clause.term),
    ['SELECT', 'FROM', 'JOIN', 'GROUP BY', 'ORDER BY'],
  );
});

test('ignores keywords inside string literals and comments', () => {
  assert.deepEqual(
    sqlClausesOf("SELECT 'FROM users' AS x -- WHERE 1\nFROM t").map((clause) => clause.term),
    ['SELECT', 'FROM'],
  );
});

test('returns an empty list when no recognised clauses are present', () => {
  assert.deepEqual(sqlClausesOf('UPDATE t SET a = 1'), []);
});

test('recognises LIMIT and OFFSET and tolerates extra whitespace', () => {
  const clauses = sqlClausesOf('SELECT 1 FROM t\nORDER  BY a\nLIMIT 10 OFFSET 5');
  assert.deepEqual(
    clauses.map((clause) => clause.term),
    ['SELECT', 'FROM', 'ORDER BY', 'LIMIT', 'OFFSET'],
  );
});

test('splits a PostgreSQL locking query into clauses with their values', () => {
  const parts = splitSqlClauses(
    "SELECT id, status\nFROM jobs\nWHERE status = 'pending'\nORDER BY created_at\nFOR UPDATE SKIP LOCKED",
  );
  assert.deepEqual(
    parts.map((part) => part.term),
    ['SELECT', 'FROM', 'WHERE', 'ORDER BY', 'FOR UPDATE'],
  );
  assert.equal(parts[0].body, 'id, status');
  assert.equal(parts[1].body, 'jobs');
  assert.equal(parts[2].body, "status = 'pending'");
  assert.equal(parts[4].body, 'SKIP LOCKED');
});

test('keeps a subquery inside its clause body', () => {
  const parts = splitSqlClauses('SELECT id FROM users WHERE id IN (SELECT user_id FROM orders)');
  assert.deepEqual(
    parts.map((part) => part.term),
    ['SELECT', 'FROM', 'WHERE'],
  );
  assert.equal(parts[2].body, 'id IN (SELECT user_id FROM orders)');
});

test('captures join variants and table locks', () => {
  assert.deepEqual(
    sqlClausesOf('SELECT * FROM a LEFT JOIN b ON b.a_id = a.id').map((clause) => clause.term),
    ['SELECT', 'FROM', 'LEFT JOIN'],
  );
  assert.deepEqual(
    sqlClausesOf('LOCK TABLE users IN ACCESS EXCLUSIVE MODE').map((clause) => clause.term),
    ['LOCK TABLE'],
  );
  assert.deepEqual(
    sqlClausesOf('SELECT * FROM t FOR KEY SHARE').map((clause) => clause.term),
    ['SELECT', 'FROM', 'FOR KEY SHARE'],
  );
});

test('keeps DISTINCT ON in SELECT and splits CTEs and set operations', () => {
  const parts = splitSqlClauses(
    'WITH RECURSIVE t AS (SELECT 1 UNION ALL SELECT 2) SELECT DISTINCT ON (id) id FROM t UNION SELECT id FROM u',
  );
  assert.deepEqual(
    parts.map((part) => part.term),
    ['WITH RECURSIVE', 'SELECT', 'FROM', 'UNION', 'SELECT', 'FROM'],
  );
  assert.equal(parts[1].body, 'DISTINCT ON (id) id');
});

test('lists unique clause keywords for keyword distractors', () => {
  assert.equal(new Set(SQL_CLAUSE_KEYWORDS).size, SQL_CLAUSE_KEYWORDS.length);
  for (const term of ['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'LEFT JOIN', 'FOR UPDATE']) {
    assert.ok(SQL_CLAUSE_KEYWORDS.includes(term));
  }
});
