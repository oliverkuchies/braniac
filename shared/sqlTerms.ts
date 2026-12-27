import type { SqlClause } from './protocol';

/* eslint-disable sonarjs/no-duplicate-string -- SQL keywords intentionally repeat between the clause lists and the term glossary */

export type SqlTerm = { term: string; definition: string };
export type SqlClausePart = { term: string; body: string };

/**
 * Join variants, matched before the plain JOIN keyword so "LEFT JOIN" is captured as
 * one clause instead of splitting at "JOIN".
 */
const JOIN_KEYWORDS = [
  'LEFT OUTER JOIN',
  'RIGHT OUTER JOIN',
  'FULL OUTER JOIN',
  'INNER JOIN',
  'LEFT JOIN',
  'RIGHT JOIN',
  'FULL JOIN',
  'CROSS JOIN',
  'JOIN',
] as const;

/**
 * Top-level clauses recognised when splitting a statement, in no particular order
 * (the splitter preserves the order they appear). Covers CTEs, SELECT queries,
 * PostgreSQL locking and table locks.
 */
const CLAUSE_KEYWORDS = [
  'WITH RECURSIVE',
  'WITH',
  'SELECT',
  'FROM',
  'WHERE',
  'GROUP BY',
  'HAVING',
  'UNION ALL',
  'UNION',
  'INTERSECT',
  'EXCEPT',
  'ORDER BY',
  'LIMIT',
  'OFFSET',
  'FOR NO KEY UPDATE',
  'FOR UPDATE',
  'FOR SHARE',
  'FOR KEY SHARE',
  'LOCK TABLE',
] as const;

export const SQL_CLAUSE_KEYWORDS: string[] = [...new Set<string>([...CLAUSE_KEYWORDS, ...JOIN_KEYWORDS])];

const ALL_KEYWORDS: string[] = [...JOIN_KEYWORDS, ...CLAUSE_KEYWORDS].sort((a, b) => b.length - a.length);
const KEYWORD_PATTERN = new RegExp(
  '\\b(' + ALL_KEYWORDS.map((keyword) => escapeRegex(keyword).replace(/ /g, '\\s+')).join('|') + ')\\b',
  'gi',
);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function maskSqlStructure(sql: string): string {
  let masked = sql.replace(/'(?:[^']|'')*'/g, (match) => ' '.repeat(match.length));
  masked = masked.replace(/"(?:[^"]|"")*"/g, (match) => ' '.repeat(match.length));
  masked = masked.replace(/--[^\n]*/g, (match) => ' '.repeat(match.length));
  masked = masked.replace(/\/\*[\s\S]*?\*\//g, (match) => ' '.repeat(match.length));
  const chars = masked.split('');
  let depth = 0;
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index];
    if (char === '(') {
      depth += 1;
      chars[index] = ' ';
    } else if (char === ')') {
      depth = Math.max(0, depth - 1);
      chars[index] = ' ';
    } else if (depth > 0) {
      chars[index] = ' ';
    }
  }
  return chars.join('');
}

/**
 * Splits a SQL statement into its top-level clauses, each with its keyword and the
 * text that follows it up to the next clause. String literals, quoted identifiers,
 * comments and parenthesised subqueries or expressions are treated as part of the
 * enclosing clause's body, so CTEs, joins and locking clauses split cleanly.
 */
export function splitSqlClauses(sql: string): SqlClausePart[] {
  const masked = maskSqlStructure(sql);
  const parts: SqlClausePart[] = [];
  let previous: { term: string; end: number } | undefined;
  KEYWORD_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = KEYWORD_PATTERN.exec(masked)) !== null) {
    if (previous) {
      parts.push({ term: previous.term, body: sql.slice(previous.end, match.index).trim() });
    }
    previous = { term: match[1].replace(/\s+/g, ' '), end: match.index + match[0].length };
  }
  if (previous) {
    parts.push({ term: previous.term, body: sql.slice(previous.end).trim() });
  }
  return parts;
}

/**
 * Returns the clause keywords present in `sql`, in the order they appear, de-duplicated.
 */
export function sqlClausesOf(sql: string): SqlClause[] {
  const seen = new Set<string>();
  const clauses: SqlClause[] = [];
  for (const part of splitSqlClauses(sql)) {
    if (seen.has(part.term)) {
      continue;
    }
    seen.add(part.term);
    clauses.push({ term: part.term });
  }
  return clauses;
}

export const SQL_LANGUAGES = [
  'sql',
  'mysql',
  'pgsql',
  'plpgsql',
  'plsql',
  'postgres',
  'postgresql',
  'sqlite',
  'sqlite3',
  'tsql',
];

const TERMS: SqlTerm[] = [
  { term: 'SELECT', definition: 'Chooses the columns or values the query returns.' },
  { term: 'FROM', definition: 'Names the tables the query reads rows from.' },
  { term: 'WHERE', definition: 'Keeps only the rows that match the condition.' },
  { term: 'JOIN', definition: 'Combines rows from another table where the ON condition matches.' },
  { term: 'INNER JOIN', definition: 'Joins two tables, keeping only rows that match in both.' },
  { term: 'LEFT JOIN', definition: 'Joins two tables, keeping every row from the left table.' },
  { term: 'LEFT OUTER JOIN', definition: 'Another name for LEFT JOIN: keeps every left-table row.' },
  { term: 'RIGHT JOIN', definition: 'Joins two tables, keeping every row from the right table.' },
  { term: 'RIGHT OUTER JOIN', definition: 'Another name for RIGHT JOIN: keeps every right-table row.' },
  { term: 'FULL JOIN', definition: 'Joins two tables, keeping unmatched rows from both sides.' },
  { term: 'FULL OUTER JOIN', definition: 'Another name for FULL JOIN: keeps unmatched rows from both sides.' },
  { term: 'CROSS JOIN', definition: 'Pairs every row of one table with every row of the other.' },
  { term: 'ON', definition: 'The condition that decides which rows a join matches.' },
  { term: 'GROUP BY', definition: 'Collects rows with equal values into one result row per group.' },
  { term: 'HAVING', definition: 'Filters groups after GROUP BY, the way WHERE filters rows.' },
  { term: 'ORDER BY', definition: 'Sorts the result; ascending unless you add DESC.' },
  { term: 'LIMIT', definition: 'Returns at most this many rows.' },
  { term: 'OFFSET', definition: 'Skips this many rows before returning results.' },
  { term: 'DISTINCT', definition: 'Removes duplicate rows from the result.' },
  { term: 'DISTINCT ON', definition: 'Keeps the first row of each group, ordered as you choose (PostgreSQL).' },
  { term: 'AS', definition: 'Gives a column or table a shorter name for the rest of the query.' },
  { term: 'WITH', definition: 'Starts a named subquery (a CTE) the main query can reuse.' },
  { term: 'WITH RECURSIVE', definition: 'Starts a CTE that can refer to its own earlier rows.' },
  { term: 'UNION', definition: 'Stacks two result sets and removes duplicate rows.' },
  { term: 'UNION ALL', definition: 'Stacks two result sets and keeps duplicate rows.' },
  { term: 'EXISTS', definition: 'True when the subquery returns at least one row.' },
  { term: 'NOT EXISTS', definition: 'True when the subquery returns no rows.' },
  { term: 'IN', definition: 'True when the value is one of the values in the list or subquery.' },
  { term: 'NOT IN', definition: 'True when the value is not in the list or subquery.' },
  { term: 'BETWEEN', definition: 'True when the value falls inside an inclusive range.' },
  { term: 'LIKE', definition: 'Matches text against a pattern; % means any run of characters.' },
  { term: 'ILIKE', definition: 'A case-insensitive LIKE (PostgreSQL).' },
  { term: 'IS NULL', definition: 'Matches rows where the value is missing.' },
  { term: 'IS NOT NULL', definition: 'Matches rows where the value is present.' },
  { term: 'NOT NULL', definition: 'Rejects NULL values in this column or expression.' },
  { term: 'NULL', definition: 'A missing or unknown value, not zero or empty text.' },
  { term: 'AND', definition: 'Both conditions must be true.' },
  { term: 'OR', definition: 'At least one condition must be true.' },
  { term: 'NOT', definition: 'Reverses a condition.' },
  { term: 'ASC', definition: 'Sorts from smallest to largest.' },
  { term: 'DESC', definition: 'Sorts from largest to smallest.' },
  { term: 'INSERT INTO', definition: 'Adds new rows to a table.' },
  { term: 'VALUES', definition: 'Supplies the row data for an INSERT.' },
  { term: 'UPDATE', definition: 'Changes existing rows in a table.' },
  { term: 'SET', definition: 'Names the columns and their new values in an UPDATE.' },
  { term: 'DELETE FROM', definition: 'Removes rows from a table.' },
  { term: 'RETURNING', definition: 'Returns the rows an INSERT, UPDATE or DELETE changed.' },
  { term: 'ON CONFLICT', definition: 'Says what to do when an insert would violate a unique constraint.' },
  { term: 'DO UPDATE', definition: 'Turns ON CONFLICT into an upsert by updating the existing row.' },
  { term: 'DO NOTHING', definition: 'Skips a conflicting row instead of failing.' },
  { term: 'CREATE TABLE', definition: 'Defines a new table and its columns.' },
  { term: 'CREATE INDEX', definition: 'Adds an index that speeds up lookups on these columns.' },
  { term: 'CREATE VIEW', definition: 'Saves a query under a name you can select from.' },
  { term: 'CREATE OR REPLACE', definition: 'Creates an object, or replaces it if it already exists.' },
  { term: 'ALTER TABLE', definition: 'Changes an existing table’s structure.' },
  { term: 'ADD COLUMN', definition: 'Adds a new column to an existing table.' },
  { term: 'DROP COLUMN', definition: 'Removes a column and its data from the table.' },
  { term: 'DROP TABLE', definition: 'Deletes a table and all its rows.' },
  { term: 'DROP INDEX', definition: 'Removes an index; the table and its rows stay.' },
  { term: 'TRUNCATE', definition: 'Empties a table quickly, without logging every deleted row.' },
  { term: 'IF NOT EXISTS', definition: 'Skips the statement when the object already exists.' },
  { term: 'PRIMARY KEY', definition: 'The column or columns that uniquely identify each row.' },
  { term: 'FOREIGN KEY', definition: 'A column that must match a row in another table.' },
  { term: 'REFERENCES', definition: 'Names the table and column a foreign key points to.' },
  { term: 'DEFAULT', definition: 'The value used when an insert leaves this column out.' },
  { term: 'UNIQUE', definition: 'Rejects duplicate values in this column.' },
  { term: 'CHECK', definition: 'A rule every row must satisfy.' },
  { term: 'INDEX', definition: 'A lookup structure that speeds up matching, sorting and joining.' },
  { term: 'CONSTRAINT', definition: 'A named rule the database enforces on the table.' },
  { term: 'CASCADE', definition: 'Applies the change to dependent rows automatically.' },
  { term: 'RESTRICT', definition: 'Refuses the change while dependent rows still exist.' },
  { term: 'GENERATED', definition: 'Lets the database compute this column’s value.' },
  { term: 'IDENTITY', definition: 'An auto-incrementing column value supplied by the database.' },
  { term: 'SERIAL', definition: 'An auto-incrementing integer column type (PostgreSQL).' },
  { term: 'CASE', definition: 'Returns one value or another depending on conditions.' },
  { term: 'WHEN', definition: 'A condition branch inside a CASE expression.' },
  { term: 'THEN', definition: 'The value a CASE branch returns when its condition holds.' },
  { term: 'ELSE', definition: 'The fallback value when no CASE branch matches.' },
  { term: 'END', definition: 'Closes a CASE expression.' },
  { term: 'COALESCE', definition: 'Returns the first argument that is not NULL.' },
  { term: 'NULLIF', definition: 'Returns NULL when the two values are equal, otherwise the first.' },
  { term: 'CAST', definition: 'Converts a value from one type to another.' },
  { term: 'COUNT', definition: 'Counts matching rows, or non-NULL values of an expression.' },
  { term: 'SUM', definition: 'Adds up numeric values.' },
  { term: 'AVG', definition: 'Returns the mean of numeric values.' },
  { term: 'MIN', definition: 'Returns the smallest value.' },
  { term: 'MAX', definition: 'Returns the largest value.' },
  { term: 'OVER', definition: 'Runs a window function across a set of related rows.' },
  { term: 'PARTITION BY', definition: 'Splits rows into groups for a window function.' },
  { term: 'ROW_NUMBER', definition: 'Numbers rows within a window, starting at 1.' },
  { term: 'RANK', definition: 'Ranks rows within a window, leaving gaps after ties.' },
  { term: 'LAG', definition: 'Reads a value from an earlier row in the window.' },
  { term: 'LEAD', definition: 'Reads a value from a later row in the window.' },
  { term: 'NOW', definition: 'The current date and time.' },
  { term: 'CURRENT_TIMESTAMP', definition: 'The current date and time, fixed for the transaction.' },
  { term: 'BEGIN', definition: 'Starts a transaction.' },
  { term: 'COMMIT', definition: 'Makes the transaction’s changes permanent.' },
  { term: 'ROLLBACK', definition: 'Undoes the transaction’s changes.' },
  { term: 'TRANSACTION', definition: 'A group of statements that succeed or fail together.' },
  { term: 'SAVEPOINT', definition: 'A point inside a transaction you can roll back to.' },
  { term: 'EXPLAIN', definition: 'Shows the query plan instead of running the query.' },
  { term: 'ANALYZE', definition: 'Collects statistics the planner uses to choose a plan.' },
  { term: 'VACUUM', definition: 'Reclaims space left by deleted rows (PostgreSQL).' },
  { term: 'GRANT', definition: 'Gives a user permission on a database object.' },
  { term: 'REVOKE', definition: 'Removes a permission from a user.' },
  { term: 'INTEGER', definition: 'A whole-number column type.' },
  { term: 'BIGINT', definition: 'A whole-number column type with a larger range.' },
  { term: 'TEXT', definition: 'A variable-length string column type.' },
  { term: 'VARCHAR', definition: 'A string column type with a maximum length.' },
  { term: 'BOOLEAN', definition: 'A true/false column type.' },
  { term: 'TIMESTAMP', definition: 'A date and time column type.' },
  { term: 'TIMESTAMPTZ', definition: 'A timestamp that stores a time zone (PostgreSQL).' },
  { term: 'UUID', definition: 'A 128-bit identifier, often used for primary keys.' },
  { term: 'JSONB', definition: 'A binary JSON column type you can query (PostgreSQL).' },
  { term: 'NUMERIC', definition: 'An exact number type for money and other precise values.' },
  { term: 'DECIMAL', definition: 'Another name for NUMERIC: an exact decimal number.' },
  { term: 'ARRAY', definition: 'A column holding a list of values (PostgreSQL).' },
  { term: 'ENUM', definition: 'A type limited to a fixed set of labels.' },
  { term: 'FOR UPDATE', definition: 'Locks the selected rows for update until the transaction ends.' },
  { term: 'FOR NO KEY UPDATE', definition: 'Locks rows for update but still allows key-only updates (PostgreSQL).' },
  { term: 'FOR SHARE', definition: 'Locks the selected rows against updates while others can still read them.' },
  {
    term: 'FOR KEY SHARE',
    definition: 'Locks rows against deletes and key changes while allowing other updates (PostgreSQL).',
  },
  { term: 'SKIP LOCKED', definition: 'Skips rows another transaction has already locked.' },
  { term: 'NOWAIT', definition: 'Fails immediately instead of waiting for a locked row.' },
  { term: 'LOCK TABLE', definition: 'Takes a table-level lock in a chosen mode.' },
  { term: 'EXCEPT', definition: 'Returns rows from the first query that are not in the second.' },
  { term: 'INTERSECT', definition: 'Returns rows that appear in both queries.' },
  { term: 'FILTER', definition: 'Applies a condition to just this aggregate call.' },
  { term: 'LATERAL', definition: 'Lets a subquery in FROM see columns from rows to its left.' },
];

export const SQL_TERMS: SqlTerm[] = [...TERMS].sort((a, b) => b.term.length - a.term.length);
