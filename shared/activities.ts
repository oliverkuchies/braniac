import type { ActivityKind, QuizActivity, Tour } from './protocol';
import type { ActivityView, ActivityFeedback } from './model';
import type { RecallItem } from './recall';
import { activityId, activityItemsFor, recallItemsFor } from './recall';
import { basename, oneBasedLabel } from './labels';

export const COST_CHOICES = ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)', 'O(n²)', 'O(n³)', 'O(2ⁿ)'];

export type QuizPlan = {
  activities: QuizActivity[];
  recall: RecallItem[];
  activityItems: RecallItem[];
};

export function planQuiz(tour: Tour, questions: number, now = Date.now()): QuizPlan {
  const total = Math.max(1, Math.floor(questions));
  const recallItems = recallItemsFor(tour, now);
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
    .sort((a, b) => a.order - b.order);

  const recallCap = recallItems.length > 0 ? 1 : 0;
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

  const remaining = Math.max(0, total - activities.length);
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
    step: activity.step,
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
      view.checked = checked?.has(item.id) === true;
      views.push(view);
    }
  }
  return views;
}
