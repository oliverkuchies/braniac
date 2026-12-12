import type { ActivityKind, QuizActivity, Tour } from './protocol';
import type { ActivityView, ActivityFeedback, Exchange } from './model';
import type { RecallItem } from './recall';
import { activityId, activityItemsFor, recallItemsFor } from './recall';
import { pointsService } from './pointsService';
import { basename, oneBasedLabel } from './labels';
import { sameFile } from './tourRefresh';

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

export function askedSteps(tour: Tour, exchanges: Exchange[]): Set<number> {
  const steps = new Set<number>();
  for (const exchange of exchanges) {
    if (!exchange.question) {
      continue;
    }
    if (typeof exchange.step === 'number' && exchange.step >= 0 && exchange.step < tour.steps.length) {
      steps.add(exchange.step);
      continue;
    }
    if (!exchange.file || exchange.line === undefined) {
      continue;
    }
    const start = exchange.line;
    const end = exchange.endLine ?? exchange.line;
    tour.steps.forEach((step, index) => {
      const stepEnd = step.endLine ?? step.line;
      if (sameFile(step.file, exchange.file ?? '') && start <= stepEnd && end >= step.line) {
        steps.add(index);
      }
    });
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

export function planQuiz(
  tour: Tour,
  questions: number,
  now = Date.now(),
  signals: QuizSignals = {},
): QuizPlan {
  const total = Math.max(1, Math.floor(questions));
  const asked = signals.asked ?? new Set<number>();
  const answered = signals.answered ?? new Set<string>();
  const isAsked = (step: number | undefined) => step !== undefined && asked.has(step);
  const recallItems = rank(recallItemsFor(tour, now), (item) =>
    answered.has(item.id) ? 2 : isAsked(item.step) ? 1 : 0,
  );
  const answeredRecall = recallItems.filter((item) => answered.has(item.id)).length;
  const activityItems = activityItemsFor(tour, now);
  const itemById = new Map(activityItems.map((item) => [item.id, item]));
  const candidates = (Array.isArray(tour.activities) ? tour.activities : [])
    .map((activity, order) => ({
      activity,
      order,
      item: itemById.get(activityId(tour.sessionId, tour.id, activity.id)),
    }))
    .filter(
      (candidate): candidate is { activity: QuizActivity; order: number; item: RecallItem } =>
        candidate.item !== undefined,
    )
    .sort((a, b) => Number(isAsked(b.activity.step)) - Number(isAsked(a.activity.step)) || a.order - b.order);

  const recallCap = Math.min(recallItems.length, Math.max(recallItems.length > 0 ? 1 : 0, answeredRecall));
  const maxActivities = Math.min(Math.max(0, total - recallCap), 4);
  const activities: QuizActivity[] = [];
  const kinds = new Set<ActivityKind>();
  const seenIds = new Set<string>();
  for (const candidate of candidates) {
    if (activities.length >= maxActivities) {
      break;
    }
    if (seenIds.has(candidate.activity.id) || kinds.has(candidate.activity.kind)) {
      continue;
    }
    seenIds.add(candidate.activity.id);
    kinds.add(candidate.activity.kind);
    activities.push(candidate.activity);
  }

  const remaining = Math.max(answeredRecall, total - activities.length);
  const recall = recallItems.slice(0, remaining);

  const chosen = new Set(activities.map((activity) => activityId(tour.sessionId, tour.id, activity.id)));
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
  return COST_CHOICES.some((choice) => choice === trimmed) ? COST_CHOICES : [...COST_CHOICES, trimmed];
}

export function activityView(activity: QuizActivity, item: RecallItem): ActivityView {
  const base = {
    id: activity.id,
    recallId: item.id,
    prompt: activity.prompt,
    concept: activity.concept,
    step: item.step ?? activity.step,
    explain: activity.explain,
    where:
      item.file && item.line !== undefined
        ? `${basename(item.file)} · ${oneBasedLabel(item.line, item.endLine)}`
        : undefined,
    code: item.code,
    lastRating: item.lastRating,
    lastAnswer: item.lastAnswer,
    attempts: item.attempts,
  };

  if (activity.kind === 'order-flow') {
    const start = shuffle(activity.payload.answer, `${item.id}:start`);
    if (start.length > 1 && start.every((id, index) => id === activity.payload.answer[index])) {
      const first = start.shift();
      if (first !== undefined) {
        start.push(first);
      }
    }
    return {
      ...base,
      kind: 'order-flow',
      payload: { ...activity.payload, start },
    };
  }

  if (activity.kind === 'cost-check') {
    return {
      ...base,
      kind: 'cost-check',
      payload: {
        ...activity.payload,
        timeOptions: costOptions(activity.payload.answer.time),
        spaceOptions: costOptions(activity.payload.answer.space),
      },
    };
  }

  if (activity.kind === 'cloze') {
    return { ...base, kind: 'cloze', payload: activity.payload };
  }

  return { ...base, kind: 'what-breaks', payload: activity.payload };
}

export function activityViews(
  sessionId: string,
  tourId: string,
  activities: QuizActivity[],
  items: RecallItem[],
  feedback?: Map<string, ActivityFeedback>,
  checked?: Set<string>,
): ActivityView[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const views: ActivityView[] = [];
  for (const activity of activities) {
    const item = byId.get(activityId(sessionId, tourId, activity.id));
    if (item) {
      const view = activityView(activity, item);
      const entry = feedback?.get(item.id);
      if (entry) {
        view.feedback = entry;
      }
      view.reward = entry?.reward ?? (item.lastRating ? pointsService.answerReward(item.lastRating) : undefined);
      view.checked = checked?.has(item.id) === true;
      views.push(view);
    }
  }
  return views;
}
