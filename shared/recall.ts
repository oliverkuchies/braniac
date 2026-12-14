import { basename, oneBasedLabel } from './labels';
import type { BadgeId, RewardEvent, RewardKind } from './pointsService';
import { BADGE_IDS, pointsService, REWARD_KINDS } from './pointsService';
import type {
  AnswerReward,
  CheckFeedback,
  QuizActivity,
  RecallQuestion,
  RecallRating,
  SectionKind,
  StepCheckState,
  Tour,
  TourSection,
  TourStep,
} from './protocol';
import { ACTIVITY_KINDS, SECTION_KINDS } from './protocol';

export const MAX_RECALL_QUESTIONS = 6;

export const RATING_LABELS: Record<RecallRating, string> = {
  'got-it': 'Got it',
  shaky: 'Shaky',
  missed: 'Missed',
};

export type RecallItem = {
  id: string;
  sessionId: string;
  tourId: string;
  tourTitle: string;
  kind?: 'recall' | 'activity';
  question: string;
  answer: string;
  hint?: string;
  concept?: string;
  why?: string;
  sectionKind?: SectionKind;
  step?: number;
  file?: string;
  line?: number;
  endLine?: number;
  code?: string;
  attempts: number;
  attemptedAt?: number;
  lastRating?: RecallRating;
  lastReviewedAt?: number;
  lastAnswer?: string;
};

export type StepCheck = {
  sessionId: string;
  tourId: string;
  step: number;
  state: StepCheckState;
  at: number;
};

export type LearningFile = {
  version: 2;
  items: Record<string, RecallItem>;
  checks: Record<string, StepCheck>;
  rewards: Record<string, RewardEvent>;
};

export type RecallView = {
  id: string;
  question: string;
  answer: string;
  hint?: string;
  concept?: string;
  why?: string;
  step?: number;
  where?: string;
  code?: string;
  lastRating?: RecallRating;
  attempts?: number;
  tries?: number;
  checked?: boolean;
  feedback?: CheckFeedback;
  reward?: AnswerReward;
  answeredEarly?: boolean;
};

export type RecallFeedbackItem = {
  question: string;
  answer: string;
  model: string;
  rating: RecallRating;
  concept?: string;
};

type LearningIdentity = { sessionId: string; tourId: string };

type RecallFields = { question: string; answer: string };

type NormalizeItemInput = {
  id: string;
  item: Record<string, unknown>;
  identity: LearningIdentity;
  fields: RecallFields;
};

type RewardNumbers = { value: number; at: number };

type StepDetails = { file?: string; line?: number; endLine?: number; code?: string };

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function learningSource(value: unknown): Record<string, unknown> {
  const source = asRecord(value);
  if (!source) {
    return {};
  }
  return source;
}

function entriesOf(value: unknown): [string, unknown][] {
  const record = asRecord(value);
  if (!record) {
    return [];
  }
  return Object.entries(record);
}

function trimmedString(value: unknown): string {
  if (typeof value !== 'string') {
    return '';
  }
  return value.trim();
}

function trimmedOptional(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  return trimmed;
}

function stringOrEmpty(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  return '';
}

function stringOr(value: unknown, fallback: string): string {
  if (typeof value === 'string') {
    return value;
  }
  return fallback;
}

function stringOrUndefined(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value;
  }
  return undefined;
}

function numberOr(value: unknown, fallback: number): number {
  if (typeof value === 'number') {
    return value;
  }
  return fallback;
}

function numberOrUndefined(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return value;
  }
  return undefined;
}

function ratingOrUndefined(value: unknown): RecallRating | undefined {
  if (isRecallRating(value)) {
    return value;
  }
  return undefined;
}

function toSectionKind(value: unknown): SectionKind | undefined {
  return SECTION_KINDS.find((candidate) => candidate === value);
}

function identityOf(item: Record<string, unknown>): LearningIdentity | undefined {
  const sessionId = stringOrEmpty(item.sessionId);
  const tourId = stringOrEmpty(item.tourId);
  if (!sessionId || !tourId) {
    return undefined;
  }
  return { sessionId, tourId };
}

function feedbackItem(value: unknown): RecallFeedbackItem | undefined {
  const item = asRecord(value);
  if (!item) {
    return undefined;
  }
  const question = trimmedString(item.question);
  const model = trimmedString(item.model);
  if (!question || !model) {
    return undefined;
  }
  if (!isRecallRating(item.rating)) {
    return undefined;
  }
  return {
    question,
    answer: trimmedString(item.answer),
    model,
    rating: item.rating,
    concept: trimmedOptional(item.concept),
  };
}

export function recallFeedbackFrom(raw: unknown): RecallFeedbackItem[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const items: RecallFeedbackItem[] = [];
  for (const value of raw.slice(0, MAX_RECALL_QUESTIONS)) {
    const item = feedbackItem(value);
    if (item) {
      items.push(item);
    }
  }
  return items;
}

export function isRecallRating(value: unknown): value is RecallRating {
  return value === 'got-it' || value === 'shaky' || value === 'missed';
}

export function isStepCheckState(value: unknown): value is StepCheckState {
  return value === 'got-it' || value === 'shaky';
}

export function recallId(sessionId: string, tourId: string, index: number): string {
  return `${sessionId}:${tourId}:${index}`;
}

export function activityId(sessionId: string, tourId: string, id: string): string {
  return `${sessionId}:${tourId}:activity:${id}`;
}

export function stepCheckKey(sessionId: string, tourId: string, step: number): string {
  return `${sessionId}:${tourId}:${step}`;
}

function sectionIndexOf(step: TourStep | undefined): number | undefined {
  if (typeof step?.section === 'number') {
    return step.section;
  }
  return undefined;
}

function tourSections(tour: Tour): TourSection[] {
  if (Array.isArray(tour.sections)) {
    return tour.sections;
  }
  return [];
}

function sectionKindOf(tour: Tour, step: TourStep | undefined): SectionKind | undefined {
  const index = sectionIndexOf(step);
  if (index === undefined) {
    return undefined;
  }
  const sections = tourSections(tour);
  const kind = sections[index]?.kind;
  return toSectionKind(kind);
}

function stepIndexWithin(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return value;
  }
  return undefined;
}

function stepAt(tour: Tour, stepIndex: number | undefined): TourStep | undefined {
  if (stepIndex === undefined) {
    return undefined;
  }
  if (stepIndex < 0) {
    return undefined;
  }
  if (stepIndex >= tour.steps.length) {
    return undefined;
  }
  return tour.steps[stepIndex];
}

function stepDetails(step: TourStep | undefined): StepDetails {
  if (!step) {
    return { file: undefined, line: undefined, endLine: undefined, code: undefined };
  }
  return {
    file: step.file,
    line: step.line,
    endLine: step.endLine,
    code: step.source ?? step.code,
  };
}

function recallQuestionsOf(tour: Tour): RecallQuestion[] {
  if (!Array.isArray(tour.recall)) {
    return [];
  }
  return tour.recall.slice(0, MAX_RECALL_QUESTIONS);
}

function recallItemAt(tour: Tour, entry: RecallQuestion | undefined, index: number): RecallItem | undefined {
  if (!entry) {
    return undefined;
  }
  const question = trimmedString(entry.question);
  const answer = trimmedString(entry.answer);
  if (!question || !answer) {
    return undefined;
  }
  const stepIndex = stepIndexWithin(entry.step);
  const step = stepAt(tour, stepIndex);
  const details = stepDetails(step);
  return {
    id: recallId(tour.sessionId, tour.id, index),
    sessionId: tour.sessionId,
    tourId: tour.id,
    tourTitle: tour.title,
    kind: 'recall',
    question,
    answer,
    hint: trimmedOptional(entry.hint),
    concept: trimmedOptional(entry.concept),
    why: trimmedOptional(entry.why),
    sectionKind: sectionKindOf(tour, step),
    step: stepIndex,
    file: details.file,
    line: details.line,
    endLine: details.endLine,
    code: details.code,
    attempts: 0,
  };
}

export function recallItemsFor(tour: Tour, _now = Date.now()): RecallItem[] {
  const questions = recallQuestionsOf(tour);
  const items: RecallItem[] = [];
  questions.forEach((entry, index) => {
    const item = recallItemAt(tour, entry, index);
    if (item) {
      items.push(item);
    }
  });
  return items;
}

function isActivityValid(id: string, question: string, answer: string): boolean {
  if (!id) {
    return false;
  }
  if (!question) {
    return false;
  }
  if (!answer) {
    return false;
  }
  return true;
}

function activitiesOf(tour: Tour): QuizActivity[] {
  if (!Array.isArray(tour.activities)) {
    return [];
  }
  return tour.activities;
}

function stepValueOf(step: TourStep | undefined, stepIndex: number | undefined): number | undefined {
  if (!step) {
    return undefined;
  }
  return stepIndex;
}

function activityItemFor(tour: Tour, activity: QuizActivity | undefined): RecallItem | undefined {
  if (!activity) {
    return undefined;
  }
  const id = trimmedString(activity.id);
  const question = trimmedString(activity.prompt);
  const answer = trimmedString(activity.explain);
  if (!isActivityValid(id, question, answer)) {
    return undefined;
  }
  if (!ACTIVITY_KINDS.includes(activity.kind)) {
    return undefined;
  }
  const stepIndex = stepIndexWithin(activity.step);
  const step = stepAt(tour, stepIndex);
  const details = stepDetails(step);
  return {
    id: activityId(tour.sessionId, tour.id, id),
    sessionId: tour.sessionId,
    tourId: tour.id,
    tourTitle: tour.title,
    kind: 'activity',
    question,
    answer,
    concept: trimmedOptional(activity.concept),
    sectionKind: sectionKindOf(tour, step),
    step: stepValueOf(step, stepIndex),
    file: details.file,
    line: details.line,
    endLine: details.endLine,
    code: details.code,
    attempts: 0,
  };
}

export function activityItemsFor(tour: Tour, _now = Date.now()): RecallItem[] {
  const activities = activitiesOf(tour);
  const items: RecallItem[] = [];
  for (const activity of activities) {
    const item = activityItemFor(tour, activity);
    if (item) {
      items.push(item);
    }
  }
  return items;
}

function whereOf(item: RecallItem): string | undefined {
  if (!item.file || item.line === undefined) {
    return undefined;
  }
  const name = basename(item.file);
  const lines = oneBasedLabel(item.line, item.endLine);
  return `${name} · ${lines}`;
}

function rewardOf(item: RecallItem): AnswerReward | undefined {
  if (!item.lastRating) {
    return undefined;
  }
  return pointsService.answerReward(item.lastRating);
}

export function recallView(item: RecallItem): RecallView {
  return {
    id: item.id,
    question: item.question,
    answer: item.answer,
    hint: item.hint,
    concept: item.concept,
    why: item.why,
    step: item.step,
    where: whereOf(item),
    code: item.code,
    lastRating: item.lastRating,
    attempts: item.attempts,
    reward: rewardOf(item),
  };
}

function hasQuestionAndAnswer(item: Record<string, unknown>): boolean {
  if (typeof item.question !== 'string') {
    return false;
  }
  if (typeof item.answer !== 'string') {
    return false;
  }
  return true;
}

function recallFieldsOf(item: Record<string, unknown>): RecallFields | undefined {
  if (!hasQuestionAndAnswer(item)) {
    return undefined;
  }
  return { question: item.question as string, answer: item.answer as string };
}

function attemptedAtOf(item: Record<string, unknown>): number | undefined {
  if (typeof item.attemptedAt === 'number') {
    return item.attemptedAt;
  }
  if (typeof item.lastReviewedAt === 'number') {
    return item.lastReviewedAt;
  }
  return undefined;
}

function itemKindOf(item: Record<string, unknown>): 'recall' | 'activity' {
  if (item.kind === 'activity') {
    return 'activity';
  }
  return 'recall';
}

function recallItemFrom(input: NormalizeItemInput): RecallItem {
  const { id, item, identity, fields } = input;
  return {
    id,
    sessionId: identity.sessionId,
    tourId: identity.tourId,
    tourTitle: stringOr(item.tourTitle, 'Past tour'),
    kind: itemKindOf(item),
    question: fields.question,
    answer: fields.answer,
    hint: stringOrUndefined(item.hint),
    concept: stringOrUndefined(item.concept),
    why: stringOrUndefined(item.why),
    sectionKind: toSectionKind(item.sectionKind),
    step: numberOrUndefined(item.step),
    file: stringOrUndefined(item.file),
    line: numberOrUndefined(item.line),
    endLine: numberOrUndefined(item.endLine),
    code: stringOrUndefined(item.code),
    attempts: numberOr(item.attempts, 0),
    attemptedAt: attemptedAtOf(item),
    lastRating: ratingOrUndefined(item.lastRating),
    lastReviewedAt: numberOrUndefined(item.lastReviewedAt),
    lastAnswer: stringOrUndefined(item.lastAnswer),
  };
}

function normalizeItem(id: string, raw: unknown): RecallItem | undefined {
  const item = asRecord(raw);
  if (!item) {
    return undefined;
  }
  const fields = recallFieldsOf(item);
  if (!fields) {
    return undefined;
  }
  const identity = identityOf(item);
  if (!identity) {
    return undefined;
  }
  return recallItemFrom({ id, item, identity, fields });
}

function normalizeItems(rawItems: unknown): Record<string, RecallItem> {
  const items: Record<string, RecallItem> = {};
  for (const [id, raw] of entriesOf(rawItems)) {
    const item = normalizeItem(id, raw);
    if (item) {
      items[id] = item;
    }
  }
  return items;
}

function checkAtOf(check: Record<string, unknown>): number {
  if (typeof check.at === 'number') {
    return check.at;
  }
  return Date.now();
}

function normalizeCheck(raw: unknown): StepCheck | undefined {
  const check = asRecord(raw);
  if (!check) {
    return undefined;
  }
  const identity = identityOf(check);
  if (!identity) {
    return undefined;
  }
  if (typeof check.step !== 'number') {
    return undefined;
  }
  if (!isStepCheckState(check.state)) {
    return undefined;
  }
  return {
    sessionId: identity.sessionId,
    tourId: identity.tourId,
    step: check.step,
    state: check.state,
    at: checkAtOf(check),
  };
}

function normalizeChecks(rawChecks: unknown): Record<string, StepCheck> {
  const checks: Record<string, StepCheck> = {};
  for (const [key, raw] of entriesOf(rawChecks)) {
    const check = normalizeCheck(raw);
    if (check) {
      checks[key] = check;
    }
  }
  return checks;
}

function toRewardKind(value: unknown): RewardKind | undefined {
  return REWARD_KINDS.find((candidate) => candidate === value);
}

function toBadgeId(value: unknown): BadgeId | undefined {
  return BADGE_IDS.find((candidate) => candidate === value);
}

function rewardNumbersOf(event: Record<string, unknown>): RewardNumbers | undefined {
  if (typeof event.value !== 'number') {
    return undefined;
  }
  if (typeof event.at !== 'number') {
    return undefined;
  }
  return { value: event.value, at: event.at };
}

function recoveredOf(event: Record<string, unknown>): boolean | undefined {
  if (event.recovered === true) {
    return true;
  }
  return undefined;
}

function normalizeReward(id: string, raw: unknown): RewardEvent | undefined {
  const event = asRecord(raw);
  if (!event) {
    return undefined;
  }
  const identity = identityOf(event);
  if (!identity) {
    return undefined;
  }
  const kind = toRewardKind(event.kind);
  if (!kind) {
    return undefined;
  }
  const numbers = rewardNumbersOf(event);
  if (!numbers) {
    return undefined;
  }
  return {
    id,
    kind,
    value: numbers.value,
    at: numbers.at,
    sessionId: identity.sessionId,
    tourId: identity.tourId,
    itemId: stringOrUndefined(event.itemId),
    badge: toBadgeId(event.badge),
    recovered: recoveredOf(event),
  };
}

function normalizeRewards(rawRewards: unknown): Record<string, RewardEvent> {
  const rewards: Record<string, RewardEvent> = {};
  for (const [id, raw] of entriesOf(rawRewards)) {
    const reward = normalizeReward(id, raw);
    if (reward) {
      rewards[id] = reward;
    }
  }
  return rewards;
}

export function normalizeLearning(value: unknown): LearningFile {
  const source = learningSource(value);
  const items = normalizeItems(source.items);
  const checks = normalizeChecks(source.checks);
  const rewards = normalizeRewards(source.rewards);
  return { version: 2, items, checks, rewards };
}
