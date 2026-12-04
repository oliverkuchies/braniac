import { ACTIVITY_KINDS } from './protocol';
import type { RecallRating, StepCheckState, Tour } from './protocol';
import type { CheckFeedback } from './protocol';
import { basename, oneBasedLabel } from './labels';

export const MAX_RECALL_QUESTIONS = 5;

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
  step?: number;
  file?: string;
  line?: number;
  endLine?: number;
  code?: string;
  attempts: number;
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
  version: 1;
  items: Record<string, RecallItem>;
  checks: Record<string, StepCheck>;
};

export type RecallView = {
  id: string;
  question: string;
  answer: string;
  hint?: string;
  concept?: string;
  where?: string;
  code?: string;
  lastRating?: RecallRating;
  attempts?: number;
  checked?: boolean;
  feedback?: CheckFeedback;
};

export type RecallFeedbackItem = {
  question: string;
  answer: string;
  model: string;
  rating: RecallRating;
  concept?: string;
};

export function recallFeedbackFrom(raw: unknown): RecallFeedbackItem[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const items: RecallFeedbackItem[] = [];
  for (const value of raw.slice(0, MAX_RECALL_QUESTIONS)) {
    if (!value || typeof value !== 'object') {
      continue;
    }
    const item = value as Record<string, unknown>;
    const question = typeof item.question === 'string' ? item.question.trim() : '';
    const model = typeof item.model === 'string' ? item.model.trim() : '';
    if (!question || !model || !isRecallRating(item.rating)) {
      continue;
    }
    items.push({
      question,
      answer: typeof item.answer === 'string' ? item.answer.trim() : '',
      model,
      rating: item.rating,
      concept: typeof item.concept === 'string' && item.concept.trim() ? item.concept.trim() : undefined,
    });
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

export function recallItemsFor(tour: Tour, now = Date.now()): RecallItem[] {
  const questions = Array.isArray(tour.recall) ? tour.recall.slice(0, MAX_RECALL_QUESTIONS) : [];
  const items: RecallItem[] = [];
  questions.forEach((entry, index) => {
    const question = typeof entry?.question === 'string' ? entry.question.trim() : '';
    const answer = typeof entry?.answer === 'string' ? entry.answer.trim() : '';
    if (!question || !answer) {
      return;
    }
    const stepIndex = Number.isInteger(entry.step) ? entry.step : undefined;
    const step =
      stepIndex !== undefined && stepIndex >= 0 && stepIndex < tour.steps.length
        ? tour.steps[stepIndex]
        : undefined;
    items.push({
      id: recallId(tour.sessionId, tour.id, index),
      sessionId: tour.sessionId,
      tourId: tour.id,
      tourTitle: tour.title,
      kind: 'recall',
      question,
      answer,
      hint: typeof entry.hint === 'string' && entry.hint.trim() ? entry.hint.trim() : undefined,
      concept:
        typeof entry.concept === 'string' && entry.concept.trim() ? entry.concept.trim() : undefined,
      step: stepIndex,
      file: step?.file,
      line: step?.line,
      endLine: step?.endLine,
      code: step?.source ?? step?.code,
      attempts: 0,
    });
  });
  return items;
}

export function activityItemsFor(tour: Tour, now = Date.now()): RecallItem[] {
  const activities = Array.isArray(tour.activities) ? tour.activities : [];
  const items: RecallItem[] = [];
  for (const activity of activities) {
    const id = typeof activity?.id === 'string' ? activity.id.trim() : '';
    const question = typeof activity?.prompt === 'string' ? activity.prompt.trim() : '';
    const answer = typeof activity?.explain === 'string' ? activity.explain.trim() : '';
    if (!id || !question || !answer || !ACTIVITY_KINDS.includes(activity.kind)) {
      continue;
    }
    const stepIndex = Number.isInteger(activity.step) ? activity.step : undefined;
    const step =
      stepIndex !== undefined && stepIndex >= 0 && stepIndex < tour.steps.length
        ? tour.steps[stepIndex]
        : undefined;
    items.push({
      id: activityId(tour.sessionId, tour.id, id),
      sessionId: tour.sessionId,
      tourId: tour.id,
      tourTitle: tour.title,
      kind: 'activity',
      question,
      answer,
      concept:
        typeof activity.concept === 'string' && activity.concept.trim() ? activity.concept.trim() : undefined,
      step: step ? stepIndex : undefined,
      file: step?.file,
      line: step?.line,
      endLine: step?.endLine,
      code: step?.source ?? step?.code,
      attempts: 0,
    });
  }
  return items;
}

export function recallView(item: RecallItem): RecallView {
  return {
    id: item.id,
    question: item.question,
    answer: item.answer,
    hint: item.hint,
    concept: item.concept,
    where:
      item.file && item.line !== undefined
        ? `${basename(item.file)} · ${oneBasedLabel(item.line, item.endLine)}`
        : undefined,
    code: item.code,
    lastRating: item.lastRating,
    attempts: item.attempts,
  };
}

export function normalizeLearning(value: unknown): LearningFile {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const rawItems = source.items && typeof source.items === 'object' ? source.items : {};
  const items: Record<string, RecallItem> = {};
  for (const [id, raw] of Object.entries(rawItems as Record<string, unknown>)) {
    if (!raw || typeof raw !== 'object') {
      continue;
    }
    const item = raw as Record<string, unknown>;
    if (typeof item.question !== 'string' || typeof item.answer !== 'string') {
      continue;
    }
    const sessionId = typeof item.sessionId === 'string' ? item.sessionId : '';
    const tourId = typeof item.tourId === 'string' ? item.tourId : '';
    if (!sessionId || !tourId) {
      continue;
    }
    items[id] = {
      id,
      sessionId,
      tourId,
      tourTitle: typeof item.tourTitle === 'string' ? item.tourTitle : 'Past tour',
      kind: item.kind === 'activity' ? 'activity' : 'recall',
      question: item.question,
      answer: item.answer,
      hint: typeof item.hint === 'string' ? item.hint : undefined,
      concept: typeof item.concept === 'string' ? item.concept : undefined,
      step: typeof item.step === 'number' ? item.step : undefined,
      file: typeof item.file === 'string' ? item.file : undefined,
      line: typeof item.line === 'number' ? item.line : undefined,
      endLine: typeof item.endLine === 'number' ? item.endLine : undefined,
      code: typeof item.code === 'string' ? item.code : undefined,
      attempts: typeof item.attempts === 'number' ? item.attempts : 0,
      lastRating: isRecallRating(item.lastRating) ? item.lastRating : undefined,
      lastReviewedAt:
        typeof item.lastReviewedAt === 'number' ? item.lastReviewedAt : undefined,
      lastAnswer: typeof item.lastAnswer === 'string' ? item.lastAnswer : undefined,
    };
  }
  const rawChecks = source.checks && typeof source.checks === 'object' ? source.checks : {};
  const checks: Record<string, StepCheck> = {};
  for (const [key, raw] of Object.entries(rawChecks as Record<string, unknown>)) {
    if (!raw || typeof raw !== 'object') {
      continue;
    }
    const check = raw as Record<string, unknown>;
    const sessionId = typeof check.sessionId === 'string' ? check.sessionId : '';
    const tourId = typeof check.tourId === 'string' ? check.tourId : '';
    if (!sessionId || !tourId || typeof check.step !== 'number' || !isStepCheckState(check.state)) {
      continue;
    }
    checks[key] = {
      sessionId,
      tourId,
      step: check.step,
      state: check.state,
      at: typeof check.at === 'number' ? check.at : Date.now(),
    };
  }
  return { version: 1, items, checks };
}
