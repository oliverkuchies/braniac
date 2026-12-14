import { demoTour, expect, test, type Tour } from '../support/harness';

const SESSION_DEMO = 'session-demo';
const CALLOUT_EXPLAIN = '.callout.explain';
const EXPORT_TYPE_RETRYPOLICY = 'export type RetryPolicy = {';
const STEP_LINK = '.step-link';
const CARD_STEP_H3 = '.card.step h3';
const WITHRETRY_LOOPS_WITH_BACKOFF = 'withRetry loops with backoff';
const CALLOUT_COMPLEXITY = '.callout.complexity';
const TERM_TOOLTIP = '#term-tooltip';
const SELECT_ID_EMAIL = 'SELECT id, email';
const EXPORT_CONST_CONTROL_SELECT_CONTROLS_SELECT = "export const CONTROL_SELECT = 'controls.select';";
const SESSION_SQL = 'session-sql';
const BRIDGE_CONSTANTS = 'Bridge constants';
const PRE_CODE_SQL_TERM_DATA_TERM_SELECT = 'pre code .sql-term[data-term="SELECT"]';
const SESSION_LEGACY = 'session-legacy';
const COULD_THIS_BE_A_SECTION_INSTEAD = 'Could this be a section instead?';
const EXPORT_ASYNC_FUNCTION_WITHRETRY = 'export async function withRetry';
const SRC_UPLOADS_RETRY_TS = 'src/uploads/retry.ts';
const SESSIONS_SESSION_DEMO_POSITION_JSON = 'sessions/session-demo/position.json';
const THE_PLIST_NOW_CARRIES_THE_PACKAGE_VERSION = 'The plist now carries the package version';
const DETAILS_CALLOUT_EXPLAIN = 'details.callout.explain';

test('renders Under the hood, notes, complexity and the highlighted code', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.startTour(SESSION_DEMO, demoTour(files.paths.workspace, SESSION_DEMO));

  await expect(frame.locator('.callout.explain .label')).toHaveText('Under the hood');
  await expect(frame.locator(CALLOUT_EXPLAIN)).toContainText('keeps its literal types');
  await expect(frame.locator('details.code[open] code')).toContainText(EXPORT_TYPE_RETRYPOLICY);

  await frame.locator(STEP_LINK).nth(1).click();
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(WITHRETRY_LOOPS_WITH_BACKOFF);
  await expect(frame.locator('.callout.note .label')).toHaveText('Note');
  await expect(frame.locator('.callout.note')).toContainText('No jitter');
  await expect(frame.locator(CALLOUT_EXPLAIN)).toContainText('exponential backoff');

  await frame.locator(STEP_LINK).nth(3).click();
  await expect(frame.locator(CARD_STEP_H3)).toHaveText('pendingUploads skips done files');
  await expect(frame.locator('.callout.complexity .label')).toHaveText('Complexity');
  await expect(frame.locator('.callout.complexity .big-o')).toHaveCount(2);
  await expect(frame.locator(CALLOUT_COMPLEXITY)).toContainText('O(n + m)');
  await expect(frame.locator(CALLOUT_COMPLEXITY)).toContainText('O(m)');
  await expect(frame.locator(CALLOUT_COMPLEXITY)).toContainText('n queued, m completed');

  await frame.locator(STEP_LINK).nth(4).click();
  await expect(frame.locator(CARD_STEP_H3)).toHaveText('Backoff test with fake timers');
  await expect(frame.locator(CALLOUT_EXPLAIN)).toContainText('vi.useFakeTimers()');
  await expect(frame.locator(CALLOUT_COMPLEXITY)).toHaveCount(0);
});

test('shows the changed lines as a diff on the step', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO);
  tour.steps[0] = {
    ...tour.steps[0],
    diff: [
      { kind: 'context', text: EXPORT_TYPE_RETRYPOLICY },
      { kind: 'del', text: '  attempts: 3,' },
      { kind: 'add', text: '  attempts: 4,' },
      { kind: 'context', text: '} satisfies RetryPolicy' },
    ],
  };
  const frame = await session.startTour(SESSION_DEMO, tour);

  await expect(frame.locator('.diff-view[open]')).toBeVisible();
  await expect(frame.locator('.diff-view summary')).toHaveText('Changes');
  await expect(frame.locator('.diff-line.del')).toContainText('attempts: 3');
  await expect(frame.locator('.diff-line.add')).toContainText('attempts: 4');
  await expect(frame.locator('.diff-line.context').first()).toContainText('export type RetryPolicy');
});

test('defines glossary terms in prose, not in code', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.startTour(SESSION_DEMO, demoTour(files.paths.workspace, SESSION_DEMO));

  await frame.locator(STEP_LINK).nth(2).click();
  await expect(frame.locator(CARD_STEP_H3)).toHaveText('uploadDocument opts in');

  const term = frame.locator('.term[data-term="idempotent"]');
  await expect(term).toBeVisible();
  await expect(frame.locator('pre .term, code .term')).toHaveCount(0);

  await term.focus();
  const tooltip = frame.locator(TERM_TOOLTIP);
  await expect(tooltip).toBeVisible();
  await expect(tooltip.locator('strong')).toHaveText('idempotent');
  await expect(tooltip).toContainText('Safe to repeat');
});

test('defines SQL terms only in SQL code blocks and fenced SQL', async ({ files, launch }) => {
  files.writeProfile();
  files.writeWorkspace(
    'db/query.sql',
    [
      SELECT_ID_EMAIL,
      'FROM users',
      'LEFT JOIN teams ON teams.id = users.team_id',
      'WHERE users.active = true',
      'ORDER BY users.created_at DESC;',
      '',
    ].join('\n'),
  );
  files.writeWorkspace(
    'src/bridge.ts',
    [EXPORT_CONST_CONTROL_SELECT_CONTROLS_SELECT, 'export const FIELDS = { index: 0, count: 0 };', ''].join('\n'),
  );

  const session = await launch();
  const tour: Tour = {
    id: 'tour-sql',
    sessionId: SESSION_SQL,
    title: 'Find active users',
    cwd: files.paths.workspace,
    createdAt: Date.now(),
    steps: [
      {
        file: files.paths.workspace + '/db/query.sql',
        line: 1,
        endLine: 5,
        code: SELECT_ID_EMAIL,
        title: 'Active users query',
        what: 'Reads the active users and their teams, keeping only `sql:WHERE users.active = true` rows; `index` and `count` stay plain.',
        explain: ['The same shape in a fenced snippet:', '', '```sql', 'SELECT * FROM users WHERE id = 1', '```'].join(
          '\n',
        ),
      },
      {
        file: files.paths.workspace + '/src/bridge.ts',
        line: 1,
        endLine: 2,
        code: EXPORT_CONST_CONTROL_SELECT_CONTROLS_SELECT,
        title: BRIDGE_CONSTANTS,
        what: 'The `{ index, count }` fields keep their names.',
      },
    ],
  };
  const frame = await session.startTour(SESSION_SQL, tour);
  await expect(frame.locator(PRE_CODE_SQL_TERM_DATA_TERM_SELECT).first()).toBeVisible();
  await expect(frame.locator('pre code .sql-term[data-term="LEFT JOIN"]').first()).toBeVisible();
  await expect(frame.locator('.md pre code.language-sql .sql-term')).not.toHaveCount(0);
  await expect(frame.locator('.md :not(pre) > code.language-sql .sql-term[data-term="WHERE"]')).toBeVisible();
  await expect(frame.locator('.md :not(pre) > code:not(.language-sql) .sql-term')).toHaveCount(0);

  await frame.locator(PRE_CODE_SQL_TERM_DATA_TERM_SELECT).first().hover();
  const tooltip = frame.locator(TERM_TOOLTIP);
  await expect(tooltip).toBeVisible();
  await expect(tooltip.locator('strong')).toHaveText('SELECT');
  await expect(tooltip).toContainText('Chooses the columns or values the query returns');

  await frame.locator(STEP_LINK).nth(1).click();
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(BRIDGE_CONSTANTS);
  await expect(frame.locator('pre code .sql-term')).toHaveCount(0);
  await expect(frame.locator('.md :not(pre) > code .sql-term')).toHaveCount(0);
});

test('renders a legacy flat tour with its old callouts', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const step = (line: number, endLine: number, code: string, title: string) => ({
    file: files.paths.workspace + '/src/uploads/retry.ts',
    line,
    endLine,
    code,
    title,
    what: `Legacy explanation for ${title}.`,
  });
  const frame = await session.startTour(SESSION_LEGACY, {
    id: 'tour-legacy',
    sessionId: SESSION_LEGACY,
    title: 'An older tour',
    cwd: files.paths.workspace,
    createdAt: Date.now(),
    benefit: 'It shows how old tours still render.',
    question: COULD_THIS_BE_A_SECTION_INSTEAD,
    steps: [
      {
        ...step(1, 6, EXPORT_TYPE_RETRYPOLICY, 'Legacy step one'),
        why: 'Because older tours explained the motivation.',
        take: 'I would keep the type small.',
        learn: 'Literal types survive satisfies.',
        watch: 'Watch the retryOn narrowing.',
      },
      step(21, 35, EXPORT_ASYNC_FUNCTION_WITHRETRY, 'Legacy step two'),
    ],
  });

  await expect(session.window.locator('.tab', { hasText: 'retry.ts' }).first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(frame.locator('.eyebrow').first()).toContainText('Step 1 of 2');
  await expect(frame.locator('.progress.segmented')).toHaveCount(0);
  await expect(frame.locator('.section-tag')).toHaveCount(0);
  await expect(frame.locator('.callout.benefit summary')).toHaveText("Why it's worth it");
  await expect(frame.locator('.callout.benefit')).toContainText('old tours still render');
  await expect(frame.locator('.callout.why .label')).toHaveText('Why it is here');
  await expect(frame.locator('.callout.take .label')).toHaveText('My take');
  await expect(frame.locator('.callout.learn .label')).toHaveText('Something worth learning');
  await expect(frame.locator('.callout.watch .label')).toHaveText('Watch out for this');
  await expect(frame.locator('.steps h4')).toHaveText('All steps');

  await frame.locator(STEP_LINK).nth(1).click();
  await expect(frame.locator('.callout.food .label')).toHaveText('Food for thought');
  await expect(frame.locator('.callout.food')).toContainText(COULD_THIS_BE_A_SECTION_INSTEAD);
});

test('re-finds a moved step by its first line of code', async ({ files, launch }) => {
  files.writeProfile();
  files.writeWorkspace(
    SRC_UPLOADS_RETRY_TS,
    [
      '// A new header line',
      '// Another new line',
      '// And another',
      '',
      files.readWorkspace(SRC_UPLOADS_RETRY_TS),
    ].join('\n'),
  );
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO);
  tour.steps[0] = { ...tour.steps[0], line: 1, endLine: 13 };
  tour.steps[1] = { ...tour.steps[1], line: 21, endLine: 35 };
  const frame = await session.startTour(SESSION_DEMO, tour);
  await expect(frame.locator(CARD_STEP_H3)).toHaveText('RetryPolicy and defaults');
  const first = await files.waitForJson(
    SESSIONS_SESSION_DEMO_POSITION_JSON,
    (value) => value.tourId === tour.id && value.step === 1,
  );
  expect(first.line).toBe(5);
  expect(first.endLine).toBe(17);

  await frame.locator(STEP_LINK).nth(1).click();
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(WITHRETRY_LOOPS_WITH_BACKOFF);
  const second = await files.waitForJson(
    SESSIONS_SESSION_DEMO_POSITION_JSON,
    (value) => value.tourId === tour.id && value.step === 2,
  );
  expect(second.line).toBe(25);
  expect(second.code).toContain(EXPORT_ASYNC_FUNCTION_WITHRETRY);
});

test('folds the long parts of a large step', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO);
  tour.steps[0] = {
    ...tour.steps[0],
    explain: 'This is a deliberately long explanation. '.repeat(20),
    diff: Array.from({ length: 24 }, (_, index) => {
      let kind = 'context';
      if (index % 2) {
        kind = 'add';
      }
      return {
        kind,
        text: `changed line ${index + 1}`,
      };
    }),
    remember: [THE_PLIST_NOW_CARRIES_THE_PACKAGE_VERSION, 'LaunchServices prefers the highest version'],
  };
  const frame = await session.startTour(SESSION_DEMO, tour);

  await expect(frame.locator('.card.step')).toBeVisible();
  await expect(frame.locator('.step-ack')).toHaveCount(0);
  await expect(frame.locator(DETAILS_CALLOUT_EXPLAIN)).toHaveJSProperty('open', false);
  await expect(frame.locator('details.diff-view')).toHaveJSProperty('open', false);
  await expect(frame.locator('.remember')).toContainText(THE_PLIST_NOW_CARRIES_THE_PACKAGE_VERSION);

  await frame.locator('details.callout.explain summary').click();
  await expect(frame.locator(DETAILS_CALLOUT_EXPLAIN)).toHaveJSProperty('open', true);
});
