import demo from '../../fixtures/demo/tour.json';
import type { ProfileView } from '../../shared/guideHtml';
import type { HistorySession } from '../../shared/historyTypes';
import type { ActivityView, CurrentStep, Exchange, GuideState, QueuedTour, RecallState } from '../../shared/model';
import { COMMANDS, sectionsOf } from '../../shared/model';
import type { PointsView } from '../../shared/pointsService';
import { pointsService } from '../../shared/pointsService';
import type { SqlClause, Tour } from '../../shared/protocol';
import type { RecallView } from '../../shared/recall';
import { SQL_CLAUSE_KEYWORDS } from '../../shared/sqlTerms';
import type { Profile } from '../../shared/topics';
import { toProfile } from '../../shared/topics';
import type { GuideScene, SceneController, WebviewMessage } from './frame';

const sources = import.meta.glob('../../fixtures/demo/uploads-service/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const MINUTE = 60_000;
const NOW = Date.now();
const DEMO_SESSION_ID = 'session-demo';
const RETRY_FILE = 'src/uploads/retry.ts';
const UPLOAD_FILE = 'src/uploads/upload.ts';
const PENDING_FILE = 'src/uploads/pending.ts';
const FLAKY_WIFI_TITLE =
  'Uploads fail on flaky hotel wifi. Retry them with backoff and never send a finished file twice';

const tour: Tour = {
  id: 'tour-demo',
  sessionId: DEMO_SESSION_ID,
  createdAt: NOW - 2 * MINUTE,
  title: demo.title,
  overview: demo.overview,
  glossary: demo.glossary,
  sections: demo.sections.map((section) => ({
    ...section,
    kind: section.kind as NonNullable<Tour['sections']>[number]['kind'],
  })),
  steps: demo.steps,
};

const sections = sectionsOf(tour);

function source(file: string): string {
  const key = Object.keys(sources).find((path) => path.endsWith(`/uploads-service/${file}`));
  if (!key) {
    throw new Error(`The demo workspace has no ${file}`);
  }
  return sources[key];
}

function basename(file: string): string {
  return file.split('/').pop() ?? file;
}

function lines(line: number, endLine: number | undefined): string {
  if (endLine && endLine > line) {
    return `lines ${line}–${endLine}`;
  }
  return `line ${line}`;
}

function whereOf(file: string, line: number, endLine: number | undefined): string {
  return `${basename(file)} · ${lines(line, endLine)}`;
}

function sourceSlice(file: string, line: number, endLine: number | undefined): string {
  return source(file)
    .split('\n')
    .slice(line - 1, endLine ?? line)
    .join('\n');
}

function currentStep(index: number): CurrentStep {
  const step = tour.steps[index];
  return {
    title: step.title ?? basename(step.file),
    where: whereOf(step.file, step.line, step.endLine),
    what: step.what,
    explain: step.explain,
    complexity: step.complexity,
    note: step.note,
    code: sourceSlice(step.file, step.line, step.endLine),
    language: 'typescript',
  };
}

export const demoExchanges: Exchange[] = demo.exchanges.map((exchange) => ({
  ...exchange,
  file: exchange.file,
  isPending: false,
  isStale: false,
}));

export const pendingExchange: Exchange = {
  id: 'q3',
  question: 'Should the delay include jitter?',
  isPending: true,
  isStale: false,
};

export const staleExchange: Exchange = {
  id: 'q4',
  question: 'Would a 429 retry with this policy?',
  isPending: true,
  isStale: true,
};

export const updateExchange: Exchange = {
  id: 'u1',
  answer: 'I checked the test: the first retry waits 250 ms, then doubles to 500 ms.',
  file: RETRY_FILE,
  line: 31,
  isPending: false,
  isStale: false,
};

type TourStateOptions = {
  exchanges?: Exchange[];
  isReplay?: boolean;
  benefit?: string;
  question?: string;
  current?: Partial<CurrentStep>;
  queued?: QueuedTour[];
  refreshing?: boolean;
};

function tourCreatedAt(isReplay: boolean): number {
  if (isReplay) {
    return NOW - 26 * 60 * MINUTE;
  }
  return tour.createdAt;
}

export function tourState(index: number, options: TourStateOptions = {}): GuideState {
  const isReplay = options.isReplay ?? false;
  const baseStep = currentStep(index);
  const step = { ...baseStep, ...options.current };
  return {
    tour: {
      sessionId: tour.sessionId,
      id: tour.id,
      isReplay,
      createdAt: tourCreatedAt(isReplay),
      title: tour.title,
      overview: tour.overview,
      benefit: options.benefit,
      question: options.question,
      index,
      total: tour.steps.length,
      sections,
      steps: tour.steps.map((entry) => ({
        title: entry.title ?? basename(entry.file),
        where: whereOf(entry.file, entry.line, entry.endLine),
      })),
      current: step,
    },
    exchanges: options.exchanges ?? [],
    glossary: tour.glossary ?? [],
    canAsk: true,
    askContext: `Asking about ${step.where}`,
    queued: options.queued,
    refreshing: options.refreshing,
  };
}

export const demoPoints: PointsView = {
  total: 24,
  quizzes: 3,
  badges: ['first-light', 'clean-sweep'],
  week: 9,
  tier: pointsService.tierFor(24),
  retention: { kept: 9, reviewed: 11, ratio: 9 / 11 },
  topic: { label: 'API', kept: 4, reviewed: 5 },
  topics: [
    { label: 'API', kept: 4, reviewed: 5 },
    { label: 'Logic', kept: 3, reviewed: 4 },
    { label: 'Types', kept: 2, reviewed: 3 },
  ],
};

export const idleState: GuideState = {
  exchanges: [],
  glossary: [],
  canAsk: false,
  points: demoPoints,
};

export const demoProfile = toProfile({
  level: 'mid',
  goals: ['types', 'async', 'testing', 'errors'],
  focus: 'Getting fluent in NestJS',
  updatedAt: NOW,
}) as Profile;

const RETRY_CODE = sourceSlice(RETRY_FILE, 21, 35);
const UPLOAD_CODE = sourceSlice(UPLOAD_FILE, 4, 11);
const PENDING_CODE = sourceSlice(PENDING_FILE, 3, 6);
const RETRY_WHERE = whereOf(RETRY_FILE, 21, 35);
const UPLOAD_WHERE = whereOf(UPLOAD_FILE, 4, 11);
const PENDING_WHERE = whereOf(PENDING_FILE, 3, 6);
const RETRY_GUARD_CODE = 'if (!policy.retryOn(error) || ___) {\n  break;\n}';
const RETRY_BUDGET_GUARD = 'attempt === policy.attempts - 1';
const CLIENT_ERROR = 'error.status >= 500';

const recallIds = {
  returnAwait: `${DEMO_SESSION_ID}:${tour.id}:0`,
  idempotentPut: `${DEMO_SESSION_ID}:${tour.id}:1`,
  pendingUploads: `${DEMO_SESSION_ID}:${tour.id}:2`,
};

export const demoRecalls: RecallView[] = [
  {
    id: recallIds.returnAwait,
    question: 'Why does `withRetry` use `return await task()` instead of `return task()`?',
    answer:
      '`return await` keeps a rejection inside the `try`, so the `catch` sees it and retries. A bare `return task()` would skip the `catch`.',
    hint: 'Trace where the rejected promise is handled when the function returns early.',
    concept: 'async error handling',
    why: 'It is the difference between a retry loop that runs and one that silently gives up on the first failure.',
    step: 1,
    where: RETRY_WHERE,
    code: RETRY_CODE,
    lastRating: 'got-it',
    attempts: 1,
    checked: true,
    reward: pointsService.answerReward('got-it'),
  },
  {
    id: recallIds.idempotentPut,
    question: 'Why is `PUT` safe to retry, but a creating `POST` is not?',
    answer:
      '`PUT` is idempotent: sending the same body twice leaves the same state. A `POST` that creates a record can duplicate it.',
    hint: 'Think about what happens when the same request runs twice.',
    concept: 'idempotency',
    why: 'Idempotency is what makes automatic retries safe for uploads.',
    step: 2,
    where: UPLOAD_WHERE,
    code: UPLOAD_CODE,
    lastRating: 'shaky',
    attempts: 2,
    tries: 2,
    checked: false,
    feedback: {
      pending: false,
      verdict: 'close',
      text: 'You have the right idea. Name the property that makes `PUT` safe to repeat.',
    },
  },
  {
    id: recallIds.pendingUploads,
    question: 'What does `pendingUploads` do before filtering the queue?',
    answer:
      'It builds a Set of completed checksums once, so filtering is O(1) per upload instead of scanning the completed list every time.',
    hint: 'Look at the first line of the function.',
    concept: 'lookup sets',
    why: 'A Set turns an O(n · m) nested scan into an O(n + m) pass.',
    step: 3,
    where: PENDING_WHERE,
    code: PENDING_CODE,
    feedback: { pending: true },
  },
];

const [returnAwaitRecall, idempotentPutRecall, pendingUploadsRecall] = demoRecalls;

export const answeredRecalls: RecallView[] = [
  { ...returnAwaitRecall, answeredEarly: true },
  {
    ...idempotentPutRecall,
    checked: true,
    lastRating: 'shaky',
    tries: 1,
    feedback: { pending: false, verdict: 'correct', text: 'Yes: retries need an idempotent request.' },
    reward: pointsService.answerReward('shaky'),
  },
  {
    ...pendingUploadsRecall,
    checked: true,
    lastRating: 'got-it',
    tries: 1,
    feedback: {
      pending: false,
      verdict: 'correct',
      text: 'Right: the Set is built once, then each lookup is constant time.',
    },
    reward: pointsService.answerReward('got-it'),
  },
];

const activityRecallId = (id: string): string => `${DEMO_SESSION_ID}:${tour.id}:activity:${id}`;

export const orderFlowActivity: ActivityView = {
  id: 'flow',
  recallId: activityRecallId('flow'),
  kind: 'order-flow',
  prompt: 'Put the retry flow back in order.',
  concept: 'retry flow',
  step: 1,
  explain:
    'A file is sent with PUT, a bad status becomes an error, and `withRetry` decides whether to try again or fail fast.',
  where: UPLOAD_WHERE,
  payload: {
    nodes: [
      { id: 'send', label: 'Send the PUT to /api/uploads/:id' },
      { id: 'check', label: 'Check response.ok' },
      { id: 'throw', label: 'Throw an error with the status' },
      { id: 'retry', label: 'withRetry retries 5xx or network errors' },
    ],
    edges: [
      ['send', 'check'],
      ['check', 'throw'],
      ['throw', 'retry'],
    ],
    answer: ['send', 'check', 'throw', 'retry'],
    start: ['throw', 'send', 'retry', 'check'],
  },
};

export const clozeActivity: ActivityView = {
  id: 'guard',
  recallId: activityRecallId('guard'),
  kind: 'cloze',
  prompt: 'Fill the guard that stops permanent errors from retrying.',
  concept: 'retry guard',
  step: 1,
  explain: '`retryOn` returns false for 4xx responses, so the loop breaks and throws the last error.',
  where: RETRY_WHERE,
  payload: {
    code: RETRY_GUARD_CODE,
    answer: RETRY_BUDGET_GUARD,
  },
};

export const clozeOptionsActivity: ActivityView = {
  id: 'gap',
  recallId: activityRecallId('gap'),
  kind: 'cloze',
  prompt: 'Fill the gap with the right retry budget check.',
  concept: 'retry budget',
  step: 1,
  explain: 'The last attempt must stop the loop before sleeping again.',
  where: RETRY_WHERE,
  payload: {
    code: RETRY_GUARD_CODE,
    answer: RETRY_BUDGET_GUARD,
    options: [RETRY_BUDGET_GUARD, CLIENT_ERROR, 'attempt > policy.attempts'],
  },
};

export const whatBreaksActivity: ActivityView = {
  id: 'break',
  recallId: activityRecallId('break'),
  kind: 'what-breaks',
  prompt: 'What breaks if the `retryOn` check is removed from `withRetry`?',
  concept: 'failure modes',
  step: 1,
  explain: 'Without `retryOn`, the loop retries every error, including 400 and 404 responses that will never succeed.',
  where: RETRY_WHERE,
  payload: {
    code: 'if (!policy.retryOn(error) || attempt === policy.attempts - 1) {\n  break;\n}',
    change: 'Removed `!policy.retryOn(error) ||` from the guard.',
    answer: 'Client errors retry until the attempt budget runs out.',
  },
};

export const costCheckActivity: ActivityView = {
  id: 'cost',
  recallId: activityRecallId('cost'),
  kind: 'cost-check',
  prompt: 'Name the time and extra space for `pendingUploads`.',
  concept: 'Set lookup',
  step: 3,
  explain: 'Building the Set is O(m), filtering the queue is O(n), and the Set holds m checksums.',
  where: PENDING_WHERE,
  payload: {
    code: PENDING_CODE,
    answer: { time: 'O(n + m)', space: 'O(m)', n: 'n queued uploads, m completed uploads' },
    timeOptions: ['O(1)', 'O(n)', 'O(n + m)', 'O(n log n)', 'O(n²)'],
    spaceOptions: ['O(1)', 'O(n)', 'O(m)', 'O(n + m)'],
  },
};

const SQL_USERS_SCHEMA = [
  { table: 'users', columns: ['id', 'name'] },
  { table: 'orders', columns: ['id', 'user_id', 'created_at'] },
];

const SQL_LATEST_ORDER =
  'SELECT u.name, MAX(o.created_at) AS recent\nFROM users u\nJOIN orders o ON o.user_id = u.id\nGROUP BY u.id, u.name\nORDER BY recent DESC';

const SQL_JOIN_CONDITION = 'orders o ON o.user_id = u.id';
const SQL_CROSS_JOIN = 'CROSS JOIN orders o';
const SQL_ORDER_ID = 'o.id';
const SQL_NAME_ASC = 'u.name ASC';
const SQL_GROUP_NAMES = 'u.id, u.name';
const SQL_SELECT_LATEST = 'u.name, MAX(o.created_at) AS recent';
const SQL_RECENT_DESC = 'recent DESC';
const SQL_LOCK_COLUMNS = 'id, status';
const SQL_PENDING = "status = 'pending'";
const SQL_SKIP_LOCKED = 'SKIP LOCKED';
const SQL_SELECT_COUNT = 'u.name, COUNT(o.id) AS orders';
const SQL_ORDERS_DESC = 'orders DESC';

function sqlKeywordOptions(term: string, offset: number): string[] {
  const pool = SQL_CLAUSE_KEYWORDS.filter((keyword) => keyword !== term);
  const first = pool[offset % pool.length];
  const second = pool[(offset + 5) % pool.length];
  const third = pool[(offset + 11) % pool.length];
  if (offset % 2 === 0) {
    return [term, first, second, third];
  }
  return [first, term, second, third];
}

function withSqlKeywords(clauses: SqlClause[]): SqlClause[] {
  return clauses.map((clause, index) => ({
    ...clause,
    keywordOptions: sqlKeywordOptions(clause.term, index),
  }));
}

export const sqlBuildActivity: ActivityView = {
  id: 'sql',
  recallId: activityRecallId('sql'),
  kind: 'sql-build',
  prompt: 'Find each user name and their most recent order date.',
  concept: 'joins and grouping',
  step: 1,
  explain: 'Joining orders lets each user\u2019s latest order be picked out with MAX and grouped by user.',
  where: UPLOAD_WHERE,
  payload: {
    answer: SQL_LATEST_ORDER,
    schema: SQL_USERS_SCHEMA,
    clauses: withSqlKeywords([
      {
        term: 'SELECT',
        answer: SQL_SELECT_LATEST,
        options: [SQL_SELECT_LATEST, 'u.name', 'MAX(o.created_at)'],
      },
      { term: 'FROM', answer: 'users u', options: ['users u', 'orders o', 'users'] },
      { term: 'JOIN', answer: SQL_JOIN_CONDITION, options: [SQL_JOIN_CONDITION, SQL_CROSS_JOIN, 'users u'] },
      { term: 'GROUP BY', answer: SQL_GROUP_NAMES, options: [SQL_GROUP_NAMES, 'u.name', SQL_ORDER_ID] },
      { term: 'ORDER BY', answer: SQL_RECENT_DESC, options: [SQL_RECENT_DESC, SQL_NAME_ASC, 'o.created_at DESC'] },
    ]),
  },
};

const SQL_LOCK_QUERY =
  "SELECT id, status\nFROM jobs\nWHERE status = 'pending'\nORDER BY created_at\nFOR UPDATE SKIP LOCKED";

export const sqlBuildLockActivity: ActivityView = {
  id: 'sql-lock',
  recallId: activityRecallId('sql-lock'),
  kind: 'sql-build',
  prompt: 'Claim the oldest pending jobs to work on, locking them so no other worker takes the same rows.',
  concept: 'row locking',
  step: 1,
  explain: 'FOR UPDATE locks the claimed rows and SKIP LOCKED skips rows another worker already took.',
  where: UPLOAD_WHERE,
  payload: {
    answer: SQL_LOCK_QUERY,
    schema: [{ table: 'jobs', columns: ['id', 'status', 'created_at'] }],
    clauses: withSqlKeywords([
      { term: 'SELECT', answer: SQL_LOCK_COLUMNS, options: [SQL_LOCK_COLUMNS, 'id', 'status'] },
      { term: 'FROM', answer: 'jobs', options: ['jobs', 'users', 'orders'] },
      { term: 'WHERE', answer: SQL_PENDING, options: [SQL_PENDING, "status = 'done'", 'id = 1'] },
      { term: 'ORDER BY', answer: 'created_at', options: ['created_at', 'id', 'status'] },
      { term: 'FOR UPDATE', answer: SQL_SKIP_LOCKED, options: [SQL_SKIP_LOCKED, 'NOWAIT'] },
    ]),
  },
};

const SQL_OPTIONS_ID = 'sql-options';

export const sqlBuildOptionsActivity: ActivityView = {
  ...sqlBuildActivity,
  id: SQL_OPTIONS_ID,
  recallId: activityRecallId(SQL_OPTIONS_ID),
  prompt: 'List each user name and their order count, most active first.',
  payload: {
    answer:
      'SELECT u.name, COUNT(o.id) AS orders\nFROM users u\nLEFT JOIN orders o ON o.user_id = u.id\nGROUP BY u.id, u.name\nORDER BY orders DESC',
    schema: SQL_USERS_SCHEMA,
    clauses: withSqlKeywords([
      {
        term: 'SELECT',
        answer: SQL_SELECT_COUNT,
        options: [SQL_SELECT_COUNT, 'COUNT(o.id), u.name', 'u.name'],
      },
      { term: 'FROM', answer: 'users u', options: ['users u', 'orders o', 'users'] },
      {
        term: 'LEFT JOIN',
        answer: SQL_JOIN_CONDITION,
        options: [SQL_JOIN_CONDITION, 'JOIN orders o ON o.user_id = u.id', SQL_CROSS_JOIN],
      },
      { term: 'GROUP BY', answer: SQL_GROUP_NAMES, options: [SQL_GROUP_NAMES, SQL_ORDER_ID, 'u.name'] },
      { term: 'ORDER BY', answer: SQL_ORDERS_DESC, options: [SQL_ORDERS_DESC, SQL_NAME_ASC, 'o.created_at'] },
    ]),
  },
};

export const sqlBuildFreeActivity: ActivityView = {
  ...sqlBuildActivity,
  id: 'sql-free',
  recallId: activityRecallId('sql-free'),
  prompt: 'Find each user name and their most recent order date, in one query.',
};

export const pendingSqlBuildActivity: ActivityView = {
  ...sqlBuildActivity,
  feedback: { pending: true },
};

export const answeredSqlBuildActivity: ActivityView = {
  ...sqlBuildActivity,
  lastRating: 'got-it',
  lastAnswer: SQL_LATEST_ORDER,
  attempts: 1,
  checked: true,
  feedback: {
    pending: false,
    verdict: 'correct',
    text: 'Right: grouping by user and taking MAX gives each latest order.',
  },
  reward: pointsService.answerReward('got-it'),
};

export const answeredOrderFlowActivity: ActivityView = {
  ...orderFlowActivity,
  lastRating: 'got-it',
  lastAnswer: 'send,check,throw,retry',
  attempts: 1,
  checked: true,
  reward: pointsService.answerReward('got-it'),
};

export const missedClozeActivity: ActivityView = {
  ...clozeOptionsActivity,
  lastRating: 'missed',
  lastAnswer: CLIENT_ERROR,
  attempts: 2,
  checked: true,
  feedback: {
    pending: false,
    verdict: 'retry',
    text: 'Not quite. The final attempt has to stop the loop even when the error is retryable.',
  },
  reward: pointsService.answerReward('missed'),
};

export const pendingWhatBreaksActivity: ActivityView = {
  ...whatBreaksActivity,
  feedback: { pending: true },
};

export const staleWhatBreaksActivity: ActivityView = {
  ...whatBreaksActivity,
  feedback: {
    pending: false,
    stale: true,
    text: "Braniac didn't reply in time. The background Claude subagent may still be working; check again, or compare your answer with the model answer.",
  },
};

export function recallState(recall: Partial<RecallState>, points: PointsView = demoPoints): GuideState {
  return {
    exchanges: [],
    glossary: tour.glossary ?? [],
    canAsk: true,
    askContext: 'Asking about retry.ts, lines 21–35',
    points,
    recall: {
      active: true,
      mode: 'tour',
      title: tour.title,
      items: [],
      ...recall,
    },
  };
}

const PROJECT = '/Users/dev/code/uploads-service';
const OTHER = '/Users/dev/code/billing-api';

type PastTour = [id: string, title: string, minutesAgo: number, steps: number, questions: number];

type PastSessionInput = {
  sessionId: string;
  cwd: string;
  title: string;
  tours: PastTour[];
};

function sessionFolder(cwd: string, relative: string | undefined): string {
  if (cwd === PROJECT) {
    return 'uploads-service';
  }
  if (relative !== undefined) {
    return relative;
  }
  return cwd.split('/').slice(-2).join('/');
}

function pastSession({ sessionId, cwd, title, tours }: PastSessionInput): HistorySession {
  const entries = tours.map(([id, tourTitle, minutesAgo, stepCount, questionCount]) => ({
    sessionId,
    id,
    title: tourTitle,
    createdAt: NOW - minutesAgo * MINUTE,
    stepCount,
    questionCount,
    sections: [],
  }));
  let relative: string | undefined;
  if (cwd.startsWith(`${PROJECT}/`)) {
    relative = cwd.slice(PROJECT.length + 1);
  }
  const createdTimes = entries.map((entry) => entry.createdAt);
  return {
    key: `${sessionId}:${cwd}`,
    sessionId,
    cwd,
    folder: sessionFolder(cwd, relative),
    isInProject: cwd === PROJECT || relative !== undefined,
    title,
    startedAt: Math.min(...createdTimes),
    updatedAt: Math.max(...createdTimes),
    tours: entries,
  };
}

export const demoHistory: HistorySession[] = [
  pastSession({
    sessionId: DEMO_SESSION_ID,
    cwd: PROJECT,
    title: FLAKY_WIFI_TITLE,
    tours: [
      ['tour-demo', tour.title, 2, 6, 2],
      ['tour-2', 'Upload progress events', 31, 4, 0],
    ],
  }),
  pastSession({
    sessionId: DEMO_SESSION_ID,
    cwd: `${PROJECT}/packages/web`,
    title: FLAKY_WIFI_TITLE,
    tours: [['tour-5', 'Retry toast in the upload list', 18, 3, 1]],
  }),
  pastSession({
    sessionId: 'session-4',
    cwd: OTHER,
    title: 'Invoices round VAT per line instead of per total',
    tours: [['tour-6', 'Round VAT on the invoice total', 95, 5, 0]],
  }),
  pastSession({
    sessionId: 'session-2',
    cwd: PROJECT,
    title: 'Add a lint rule that enforces the law of Demeter in the API',
    tours: [['tour-3', 'Law of Demeter lint rule', 26 * 60, 5, 1]],
  }),
  pastSession({
    sessionId: 'session-5',
    cwd: OTHER,
    title: 'Stripe webhooks retry forever on a 409',
    tours: [['tour-7', 'Treat 409 as delivered', 2 * 24 * 60, 4, 2]],
  }),
].sort((a, b) => b.updatedAt - a.updatedAt);

export const homeView = (profile: Profile | undefined) => ({ profile, isOnboarding: false, isEditing: false });

type CurrentTour = NonNullable<GuideState['tour']>;

function goToStep(scene: GuideScene, current: CurrentTour, index: number): GuideScene | undefined {
  if (index < 0 || index >= current.total) {
    return undefined;
  }
  const nextState = tourState(index, { exchanges: scene.state.exchanges, isReplay: current.isReplay });
  return { ...scene, state: { ...nextState } };
}

function commandTarget(command: unknown, index: number): number | undefined {
  if (command === COMMANDS.next) {
    return index + 1;
  }
  if (command === COMMANDS.prev) {
    return index - 1;
  }
  return undefined;
}

function requestedIndex(message: WebviewMessage, current: CurrentTour): number | undefined {
  if (message.type === 'goto' && typeof message.index === 'number') {
    return message.index;
  }
  if (message.type === 'command') {
    return commandTarget(message.command, current.index);
  }
  return undefined;
}

export const tourController: SceneController = (message, scene) => {
  const current = scene.state.tour;
  if (!current) {
    return undefined;
  }
  if (message.type === 'command' && message.command === COMMANDS.end) {
    return { ...scene, state: idleState };
  }
  const target = requestedIndex(message, current);
  if (target === undefined) {
    return undefined;
  }
  return goToStep(scene, current, target);
};

function keptProfile(scene: GuideScene): Profile | undefined {
  if (scene.view.isEditing) {
    return scene.view.profile;
  }
  return undefined;
}

export const onboardingController: SceneController = (message, scene) => {
  if (message.type === 'saveProfile') {
    const profile = toProfile({ ...message, updatedAt: Date.now() });
    const view = homeView(profile);
    return { ...scene, view };
  }
  if (message.type === 'skipOnboarding' || message.type === 'cancelProfile') {
    const profile = keptProfile(scene);
    const view = homeView(profile);
    return { ...scene, view };
  }
  if (message.type === 'editProfile') {
    return { ...scene, view: { ...scene.view, isEditing: true } };
  }
  return undefined;
};

const diagramStart = demo.overview.indexOf('flowchart');
const diagramEnd = demo.overview.lastIndexOf('```');

export const demoDiagram = demo.overview.slice(diagramStart, diagramEnd).trim();

export function scene(state: GuideState, view: ProfileView = homeView(demoProfile), history = demoHistory): GuideScene {
  return { state, history, view };
}
