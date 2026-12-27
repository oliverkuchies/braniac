import { basename, oneBasedLabel } from './labels';
import type { ActivityFeedback, ActivityView, Exchange } from './model';
import { pointsService } from './pointsService';
import type { ActivityKind, AnswerReward, QuizActivity, SqlBuildPayload, SqlClause, Tour, TourStep } from './protocol';
import type { RecallItem } from './recall';
import { activityId, activityItemsFor, recallItemsFor } from './recall';
import type { SqlClausePart } from './sqlTerms';
import { splitSqlClauses, SQL_CLAUSE_KEYWORDS } from './sqlTerms';
import { sameFile } from './tourRefresh';

const ORDER_FLOW_KIND = 'order-flow';
const COST_CHECK_KIND = 'cost-check';
const SQL_BUILD_KIND = 'sql-build';

export const COST_CHOICES = ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)', 'O(n²)', 'O(n³)', 'O(2ⁿ)'];

export type QuizPlan = {
  activities: QuizActivity[];
  recall: RecallItem[];
  activityItems: RecallItem[];
};

export type QuizSignals = {
  asked?: ReadonlySet<number>;
  answered?: ReadonlySet<string>;
};

type PlanSignals = {
  asked: ReadonlySet<number>;
  answered: ReadonlySet<string>;
};

type ExchangeRange = {
  file: string;
  start: number;
  end: number;
};

type MappedCandidate = {
  activity: QuizActivity;
  order: number;
  item: RecallItem | undefined;
};

type QuizCandidate = {
  activity: QuizActivity;
  order: number;
  item: RecallItem;
};

type ActivityFilters = {
  kinds: Set<ActivityKind>;
  seenIds: Set<string>;
};

type ActivityFeedbackSource = {
  feedback?: Map<string, ActivityFeedback>;
  checked?: Set<string>;
};

function addByStep(tour: Tour, exchange: Exchange, steps: Set<number>): boolean {
  const step = exchange.step;
  if (typeof step !== 'number') {
    return false;
  }
  if (step >= 0 && step < tour.steps.length) {
    steps.add(step);
    return true;
  }
  return false;
}

function isOverlappingStep(step: TourStep, range: ExchangeRange): boolean {
  const stepEnd = step.endLine ?? step.line;
  const same = sameFile(step.file, range.file);
  if (!same) {
    return false;
  }
  const afterStart = range.start <= stepEnd;
  if (!afterStart) {
    return false;
  }
  return range.end >= step.line;
}

function addOverlappingSteps(tour: Tour, range: ExchangeRange, steps: Set<number>): void {
  tour.steps.forEach((step, index) => {
    if (isOverlappingStep(step, range)) {
      steps.add(index);
    }
  });
}

function rangeForExchange(exchange: Exchange): ExchangeRange | undefined {
  const file = exchange.file;
  const start = exchange.line;
  if (!file || start === undefined) {
    return undefined;
  }
  let end = start;
  if (exchange.endLine !== undefined) {
    end = exchange.endLine;
  }
  return { file, start, end };
}

function addAskedExchange(tour: Tour, exchange: Exchange, steps: Set<number>): void {
  if (!exchange.question) {
    return;
  }
  if (addByStep(tour, exchange, steps)) {
    return;
  }
  const range = rangeForExchange(exchange);
  if (!range) {
    return;
  }
  addOverlappingSteps(tour, range, steps);
}

export function askedSteps(tour: Tour, exchanges: Exchange[]): Set<number> {
  const steps = new Set<number>();
  for (const exchange of exchanges) {
    addAskedExchange(tour, exchange, steps);
  }
  return steps;
}

export function questionsForStep(tour: Tour, exchanges: Exchange[], step: number | undefined): string[] {
  if (step === undefined) {
    return [];
  }
  return exchanges
    .filter((exchange) => exchange.question && askedSteps(tour, [exchange]).has(step))
    .map((exchange) => exchange.question as string)
    .slice(-3);
}

function rank<T>(items: T[], score: (item: T) => number): T[] {
  return items
    .map((item, order) => ({ item, order, score: score(item) }))
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map((entry) => entry.item);
}

function isAskedStep(step: number | undefined, asked: ReadonlySet<number>): boolean {
  if (step === undefined) {
    return false;
  }
  return asked.has(step);
}

function recallScore(item: RecallItem, signals: PlanSignals): number {
  if (signals.answered.has(item.id)) {
    return 2;
  }
  if (isAskedStep(item.step, signals.asked)) {
    return 1;
  }
  return 0;
}

function rankedRecallItems(tour: Tour, now: number, signals: PlanSignals): RecallItem[] {
  const items = recallItemsFor(tour, now);
  return rank(items, (item) => recallScore(item, signals));
}

function countAnswered(items: RecallItem[], answered: ReadonlySet<string>): number {
  return items.filter((item) => answered.has(item.id)).length;
}

function askedWeight(step: number | undefined, asked: ReadonlySet<number>): number {
  if (isAskedStep(step, asked)) {
    return 1;
  }
  return 0;
}

function sortCandidates(candidates: QuizCandidate[], asked: ReadonlySet<number>): QuizCandidate[] {
  return candidates.sort((a, b) => {
    const bWeight = askedWeight(b.activity.step, asked);
    const aWeight = askedWeight(a.activity.step, asked);
    return bWeight - aWeight || a.order - b.order;
  });
}

function tourActivities(tour: Tour): QuizActivity[] {
  if (Array.isArray(tour.activities)) {
    return tour.activities;
  }
  return [];
}

function mappedCandidates(tour: Tour, itemById: Map<string, RecallItem>): MappedCandidate[] {
  const activities = tourActivities(tour);
  return activities.map((activity, order) => {
    const id = activityId(tour.sessionId, tour.id, activity.id);
    return { activity, order, item: itemById.get(id) };
  });
}

function isQuizCandidate(candidate: MappedCandidate): candidate is QuizCandidate {
  return candidate.item !== undefined;
}

function quizCandidates(tour: Tour, activityItems: RecallItem[], asked: ReadonlySet<number>): QuizCandidate[] {
  const entries: [string, RecallItem][] = activityItems.map((item) => [item.id, item]);
  const itemById = new Map(entries);
  const mapped = mappedCandidates(tour, itemById);
  const candidates = mapped.filter(isQuizCandidate);
  return sortCandidates(candidates, asked);
}

function isFreshCandidate(candidate: QuizCandidate, filters: ActivityFilters): boolean {
  if (filters.seenIds.has(candidate.activity.id)) {
    return false;
  }
  return !filters.kinds.has(candidate.activity.kind);
}

function selectActivities(candidates: QuizCandidate[], maxActivities: number): QuizActivity[] {
  const activities: QuizActivity[] = [];
  const filters: ActivityFilters = { kinds: new Set<ActivityKind>(), seenIds: new Set<string>() };
  for (const candidate of candidates) {
    if (activities.length >= maxActivities) {
      break;
    }
    if (!isFreshCandidate(candidate, filters)) {
      continue;
    }
    filters.seenIds.add(candidate.activity.id);
    filters.kinds.add(candidate.activity.kind);
    activities.push(candidate.activity);
  }
  return activities;
}

function resolvePlanNow(now: number | undefined): number {
  if (now === undefined) {
    return Date.now();
  }
  return now;
}

function resolvePlanSignals(signals: QuizSignals | undefined): QuizSignals {
  if (signals) {
    return signals;
  }
  return {};
}

function minimumRecallCount(items: RecallItem[]): number {
  if (items.length > 0) {
    return 1;
  }
  return 0;
}

export function planQuiz(tour: Tour, ...rest: [questions: number, now?: number, signals?: QuizSignals]): QuizPlan {
  const questions = rest[0];
  const now = resolvePlanNow(rest[1]);
  const signals = resolvePlanSignals(rest[2]);
  const floored = Math.floor(questions);
  const total = Math.max(1, floored);
  const asked = signals.asked ?? new Set<number>();
  const answered = signals.answered ?? new Set<string>();
  const planSignals: PlanSignals = { asked, answered };
  const recallItems = rankedRecallItems(tour, now, planSignals);
  const answeredRecall = countAnswered(recallItems, answered);
  const activityItems = activityItemsFor(tour, now);
  const candidates = quizCandidates(tour, activityItems, asked);
  const minimumRecall = minimumRecallCount(recallItems);
  const lowerBound = Math.max(minimumRecall, answeredRecall);
  const recallCap = Math.min(recallItems.length, lowerBound);
  const available = Math.max(0, total - recallCap);
  const maxActivities = Math.min(available, 4);
  const activities = selectActivities(candidates, maxActivities);
  const remaining = Math.max(answeredRecall, total - activities.length);
  const recall = recallItems.slice(0, remaining);
  const chosenIds = activities.map((activity) => activityId(tour.sessionId, tour.id, activity.id));
  const chosen = new Set(chosenIds);
  return {
    activities,
    recall,
    activityItems: activityItems.filter((item) => chosen.has(item.id)),
  };
}

function hashSeed(seed: string): number {
  let value = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    value ^= seed.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

function shuffle<T>(items: T[], seed: string): T[] {
  const out = [...items];
  let state = hashSeed(seed) || 1;
  for (let index = out.length - 1; index > 0; index -= 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const swap = state % (index + 1);
    [out[index], out[swap]] = [out[swap], out[index]];
  }
  return out;
}

function costOptions(answer: string): string[] {
  const trimmed = answer.trim();
  const included = COST_CHOICES.some((choice) => choice === trimmed);
  if (included) {
    return COST_CHOICES;
  }
  return [...COST_CHOICES, trimmed];
}

function activityWhere(item: RecallItem): string | undefined {
  if (!item.file) {
    return undefined;
  }
  if (item.line === undefined) {
    return undefined;
  }
  const name = basename(item.file);
  const label = oneBasedLabel(item.line, item.endLine);
  return `${name} · ${label}`;
}

function baseActivityView(activity: QuizActivity, item: RecallItem) {
  return {
    id: activity.id,
    recallId: item.id,
    prompt: activity.prompt,
    concept: activity.concept,
    step: item.step ?? activity.step,
    explain: activity.explain,
    where: activityWhere(item),
    code: item.code,
    lastRating: item.lastRating,
    lastAnswer: item.lastAnswer,
    attempts: item.attempts,
  };
}

function orderFlowStart(answer: string[], item: RecallItem): string[] {
  const start = shuffle(answer, `${item.id}:start`);
  if (start.length > 1 && start.every((id, index) => id === answer[index])) {
    const first = start.shift();
    if (first !== undefined) {
      start.push(first);
    }
  }
  return start;
}

export function activityView(activity: QuizActivity, item: RecallItem): ActivityView {
  const base = baseActivityView(activity, item);

  if (activity.kind === ORDER_FLOW_KIND) {
    const answer = activity.payload.answer;
    const start = orderFlowStart(answer, item);
    return {
      ...base,
      kind: ORDER_FLOW_KIND,
      payload: { ...activity.payload, start },
    };
  }

  if (activity.kind === COST_CHECK_KIND) {
    const answer = activity.payload.answer;
    const timeOptions = costOptions(answer.time);
    const spaceOptions = costOptions(answer.space);
    return {
      ...base,
      kind: COST_CHECK_KIND,
      payload: {
        ...activity.payload,
        timeOptions,
        spaceOptions,
      },
    };
  }

  if (activity.kind === 'cloze') {
    return { ...base, kind: 'cloze', payload: activity.payload };
  }

  if (activity.kind === SQL_BUILD_KIND) {
    return sqlBuildView(base, activity);
  }

  return { ...base, kind: 'what-breaks', payload: activity.payload };
}

type BaseActivityView = ReturnType<typeof baseActivityView>;
type SqlBuildQuizActivity = Extract<QuizActivity, { kind: typeof SQL_BUILD_KIND }>;

function sqlBodiesExcluding(parts: SqlClausePart[], body: string): string[] {
  const bodies: string[] = [];
  for (const part of parts) {
    const candidate = part.body.trim();
    if (!candidate || candidate === body || bodies.includes(candidate)) {
      continue;
    }
    bodies.push(candidate);
  }
  return bodies;
}

/**
 * Builds the click-to-fill buttons for a clause: the correct value plus up to three
 * values drawn from the other clauses, shuffled so the answer is not always first.
 */
function sqlDerivedOptions(body: string, parts: SqlClausePart[], seed: string): string[] {
  if (!body) {
    return [];
  }
  const others = sqlBodiesExcluding(parts, body);
  const picked = shuffle(others, `${seed}:d`).slice(0, 3);
  const candidates = [body, ...picked];
  return shuffle(candidates, `${seed}:o`);
}

type SqlClauseMatch = { parts: SqlClausePart[]; used: Set<number> };
type SqlClauseMatchContext = SqlClauseMatch & { answer: string };
type SqlOptionsContext = { parts: SqlClausePart[]; seed: string };

function sqlOptionsWithCorrect(options: string[] | undefined, body: string, context: SqlOptionsContext): string[] {
  if (!options) {
    return sqlDerivedOptions(body, context.parts, context.seed);
  }
  if (options.length === 0) {
    return sqlDerivedOptions(body, context.parts, context.seed);
  }
  if (!body) {
    return options;
  }
  if (options.includes(body)) {
    return options;
  }
  const combined = [...options, body];
  return shuffle(combined, context.seed);
}

function sqlKeywordOptions(term: string, answer: string, index: number): string[] {
  const wanted = term.trim().toLowerCase();
  const others = SQL_CLAUSE_KEYWORDS.filter((keyword) => keyword.toLowerCase() !== wanted);
  const seed = `${answer}:${index}:${term}:keywords`;
  const picked = shuffle(others, `${seed}:d`).slice(0, 3);
  return shuffle([term, ...picked], `${seed}:o`);
}

function sqlTakePart(parts: SqlClausePart[], used: Set<number>, term: string): SqlClausePart | undefined {
  const wanted = term.trim().toLowerCase();
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    if (!used.has(index) && part.term.toLowerCase() === wanted) {
      used.add(index);
      return part;
    }
  }
  return undefined;
}

function sqlTakePartAt(parts: SqlClausePart[], used: Set<number>, index: number): SqlClausePart | undefined {
  if (index >= parts.length || used.has(index)) {
    return undefined;
  }
  used.add(index);
  return parts[index];
}

function sqlBodyForClause(clause: SqlClause, match: SqlClauseMatch, index: number): string {
  const matched = sqlTakePart(match.parts, match.used, clause.term);
  if (matched) {
    return matched.body;
  }
  const fallback = sqlTakePartAt(match.parts, match.used, index);
  if (fallback) {
    return fallback.body;
  }
  return '';
}

function sqlClauseView(clause: SqlClause, index: number, context: SqlClauseMatchContext): SqlClause {
  const body = sqlBodyForClause(clause, context, index);
  const seed = `${context.answer}:${index}:${clause.term}`;
  const options = sqlOptionsWithCorrect(clause.options, body, { parts: context.parts, seed });
  const resolved: SqlClause = {
    term: clause.term,
    keywordOptions: sqlKeywordOptions(clause.term, context.answer, index),
  };
  if (options.length > 0) {
    resolved.options = options;
  }
  if (body) {
    resolved.answer = body;
  }
  return resolved;
}

function sqlExplicitClauses(explicit: SqlClause[], context: SqlClauseMatchContext): SqlClause[] {
  return explicit.map((clause, index) => sqlClauseView(clause, index, context));
}

function sqlDerivedClauses(payload: SqlBuildPayload, parts: SqlClausePart[]): SqlClause[] {
  return parts.map((part, index) => {
    const seed = `${payload.answer}:${index}:${part.term}`;
    const options = sqlDerivedOptions(part.body, parts, seed);
    const clause: SqlClause = {
      term: part.term,
      keywordOptions: sqlKeywordOptions(part.term, payload.answer, index),
    };
    if (part.body) {
      clause.answer = part.body;
    }
    if (options.length > 0) {
      clause.options = options;
    }
    return clause;
  });
}

/**
 * Builds the clause-by-clause scaffold. Every clause is chosen by clicking a keyword
 * button, then (unless the clause is keyword-only) its value button. Whether clauses
 * were derived from the answer query or supplied by the author, each clause gets
 * keyword choices and click-to-fill value options: the correct one plus up to three
 * distractors, shuffled so the answer is not always first. Author clauses keep their
 * order and any missing choices are derived.
 */
function sqlBuildClauses(payload: SqlBuildPayload): SqlClause[] {
  const parts = splitSqlClauses(payload.answer);
  if (payload.clauses && payload.clauses.length > 0) {
    const context: SqlClauseMatchContext = { answer: payload.answer, parts, used: new Set<number>() };
    return sqlExplicitClauses(payload.clauses, context);
  }
  return sqlDerivedClauses(payload, parts);
}

function sqlBuildView(base: BaseActivityView, activity: SqlBuildQuizActivity): ActivityView {
  const payload = activity.payload;
  return {
    ...base,
    kind: SQL_BUILD_KIND,
    payload: {
      answer: payload.answer,
      schema: payload.schema,
      clauses: sqlBuildClauses(payload),
    },
  };
}

function defaultReward(item: RecallItem): AnswerReward | undefined {
  if (!item.lastRating) {
    return undefined;
  }
  return pointsService.answerReward(item.lastRating);
}

function entryFor(item: RecallItem, source: ActivityFeedbackSource): ActivityFeedback | undefined {
  const feedback = source.feedback;
  if (!feedback) {
    return undefined;
  }
  return feedback.get(item.id);
}

function isCheckedItem(item: RecallItem, source: ActivityFeedbackSource): boolean {
  const checked = source.checked;
  if (!checked) {
    return false;
  }
  return checked.has(item.id);
}

function chosenReward(item: RecallItem, entry: ActivityFeedback | undefined): AnswerReward | undefined {
  let reward: AnswerReward | undefined = undefined;
  if (entry) {
    reward = entry.reward;
  }
  if (reward !== undefined) {
    return reward;
  }
  return defaultReward(item);
}

function applyActivityFeedback(view: ActivityView, item: RecallItem, source: ActivityFeedbackSource): void {
  const entry = entryFor(item, source);
  if (entry) {
    view.feedback = entry;
  }
  view.reward = chosenReward(item, entry);
  view.checked = isCheckedItem(item, source);
}

export function activityViews(
  sessionId: string,
  tourId: string,
  ...rest: [
    activities: QuizActivity[],
    items: RecallItem[],
    feedback?: Map<string, ActivityFeedback>,
    checked?: Set<string>,
  ]
): ActivityView[] {
  const activities = rest[0];
  const items = rest[1];
  const feedback = rest[2];
  const checked = rest[3];
  const entries: [string, RecallItem][] = items.map((item) => [item.id, item]);
  const byId = new Map(entries);
  const views: ActivityView[] = [];
  const source: ActivityFeedbackSource = { feedback, checked };
  for (const activity of activities) {
    const id = activityId(sessionId, tourId, activity.id);
    const item = byId.get(id);
    if (!item) {
      continue;
    }
    const view = activityView(activity, item);
    applyActivityFeedback(view, item, source);
    views.push(view);
  }
  return views;
}
