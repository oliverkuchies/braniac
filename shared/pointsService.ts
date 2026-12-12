import type { AnswerReward, RecallRating, SectionKind } from './protocol';

export const REWARD_POINTS = {
  gotIt: 3,
  shaky: 1,
  missed: 0,
  quizComplete: 2,
  cleanSweep: 3,
  skip: 0,
} as const;

export const REWARD_KINDS = ['answer', 'miss', 'quiz-complete', 'skip', 'badge'] as const;

export type RewardKind = (typeof REWARD_KINDS)[number];

export const BADGE_IDS = ['first-light', 'clean-sweep', 'recovery'] as const;

export type BadgeId = (typeof BADGE_IDS)[number];

export const BADGE_LABELS: Record<BadgeId, string> = {
  'first-light': 'First Light',
  'clean-sweep': 'Clean Sweep',
  recovery: 'Recovery',
};

export const TIERS = [
  {
    id: 'fresh-mind',
    label: 'Fresh Mind',
    at: 0,
    description: 'Where everyone starts.',
  },
  {
    id: 'well-read',
    label: 'Well-read',
    at: 25,
    description: 'The patterns are starting to stick.',
  },
  {
    id: 'sharp',
    label: 'Sharp',
    at: 60,
    description: 'You remember why things work.',
  },
  {
    id: 'encyclopedic',
    label: 'Encyclopedic',
    at: 120,
    description: 'A lot of ground covered.',
  },
] as const;

export type Tier = (typeof TIERS)[number];

export type TierId = Tier['id'];

export type TierView = {
  id: TierId;
  label: string;
  description: string;
  at: number;
  next?: {
    label: string;
    at: number;
    remaining: number;
    progress: number;
  };
};

export const SECTION_LABELS: Record<SectionKind, string> = {
  data: 'Data',
  api: 'API',
  logic: 'Logic',
  ui: 'UI',
  types: 'Types',
  tests: 'Tests',
  tooling: 'Tooling',
  config: 'Config',
  docs: 'Docs',
  other: 'Other',
};

export type RewardEvent = {
  id: string;
  kind: RewardKind;
  value: number;
  at: number;
  sessionId: string;
  tourId: string;
  itemId?: string;
  badge?: BadgeId;
  recovered?: boolean;
};

export type RewardItem = {
  attemptedAt?: number;
  lastRating?: RecallRating;
  sectionKind?: SectionKind;
};

export type RetentionView = {
  kept: number;
  reviewed: number;
  ratio: number;
};

export type TopicStrength = {
  label: string;
  kept: number;
  reviewed: number;
};

export type QuizRewardView = {
  total: number;
  quizzes: number;
  badges: BadgeId[];
  earned: number;
  correct: number;
  answered: number;
  totalItems: number;
  completed: boolean;
  skipped: boolean;
};

export type PointsView = {
  total: number;
  quizzes: number;
  badges: BadgeId[];
  week: number;
  tier: TierView;
  retention?: RetentionView;
  topic?: TopicStrength;
};

export class PointsService {
  floor(value: number): number {
    return Math.max(0, value);
  }

  isCorrectRating(rating: RecallRating): boolean {
    return rating === 'got-it' || rating === 'shaky';
  }

  pointsForRating(rating: RecallRating): number {
    if (rating === 'got-it') {
      return REWARD_POINTS.gotIt;
    }
    if (rating === 'shaky') {
      return REWARD_POINTS.shaky;
    }
    return REWARD_POINTS.missed;
  }

  answerReward(rating: RecallRating): AnswerReward {
    const points = this.floor(this.pointsForRating(rating));
    if (rating === 'got-it') {
      return { points, mood: 'happy', text: 'Locked in.' };
    }
    if (rating === 'shaky') {
      return { points, mood: 'happy', text: 'Close, and you got there.' };
    }
    return { points, mood: 'sad', text: 'Not yet. The model answer below shows what you missed.' };
  }

  eventPoints(event: RewardEvent): number {
    return Math.max(0, event.value);
  }

  answerKey(itemId: string): string {
    return `answer:${itemId}`;
  }

  quizCompleteKey(sessionId: string, tourId: string): string {
    return `quiz-complete:${sessionId}:${tourId}`;
  }

  skipKey(sessionId: string, tourId: string, since: number): string {
    return `skip:${sessionId}:${tourId}:${since}`;
  }

  badgeKey(badge: BadgeId, suffix = ''): string {
    return `badge:${badge}${suffix ? `:${suffix}` : ''}`;
  }

  tierFor(total: number): TierView {
    const score = this.floor(total);
    let index = 0;
    for (let candidate = 0; candidate < TIERS.length; candidate += 1) {
      if (score >= TIERS[candidate].at) {
        index = candidate;
      }
    }
    const tier = TIERS[index];
    const nextTier = TIERS[index + 1];
    return {
      id: tier.id,
      label: tier.label,
      description: tier.description,
      at: tier.at,
      next: nextTier
        ? {
            label: nextTier.label,
            at: nextTier.at,
            remaining: nextTier.at - score,
            progress:
              nextTier.at > tier.at
                ? Math.min(1, Math.max(0, (score - tier.at) / (nextTier.at - tier.at)))
                : 0,
          }
        : undefined,
    };
  }

  retentionOf(items: RewardItem[]): RetentionView | undefined {
    const reviewed = items.filter((item) => item.attemptedAt !== undefined);
    if (reviewed.length === 0) {
      return undefined;
    }
    const kept = reviewed.filter((item) => item.lastRating && this.isCorrectRating(item.lastRating)).length;
    return { kept, reviewed: reviewed.length, ratio: kept / reviewed.length };
  }

  topicStrength(items: RewardItem[]): TopicStrength | undefined {
    const totals = new Map<SectionKind, { kept: number; reviewed: number }>();
    for (const item of items) {
      if (item.attemptedAt === undefined || !item.sectionKind || item.sectionKind === 'other') {
        continue;
      }
      const bucket = totals.get(item.sectionKind) ?? { kept: 0, reviewed: 0 };
      bucket.reviewed += 1;
      if (item.lastRating && this.isCorrectRating(item.lastRating)) {
        bucket.kept += 1;
      }
      totals.set(item.sectionKind, bucket);
    }
    let best: { kind: SectionKind; kept: number; reviewed: number } | undefined;
    for (const [kind, bucket] of totals) {
      if (bucket.reviewed < 2) {
        continue;
      }
      const ratio = bucket.kept / bucket.reviewed;
      const bestRatio = best ? best.kept / best.reviewed : -1;
      if (!best || ratio > bestRatio || (ratio === bestRatio && bucket.reviewed > best.reviewed)) {
        best = { kind, ...bucket };
      }
    }
    return best
      ? { label: SECTION_LABELS[best.kind], kept: best.kept, reviewed: best.reviewed }
      : undefined;
  }

  summary(events: RewardEvent[], now = Date.now(), items: RewardItem[] = []): PointsView {
    const weekStart = now - 7 * 24 * 60 * 60 * 1000;
    const earned = new Set<BadgeId>();
    let total = 0;
    let quizzes = 0;
    let week = 0;
    for (const event of events) {
      const points = this.eventPoints(event);
      total += points;
      if (event.kind === 'quiz-complete') {
        quizzes += 1;
      }
      if (event.badge) {
        earned.add(event.badge);
      }
      if (event.at >= weekStart) {
        week += points;
      }
    }
    const score = this.floor(total);
    return {
      total: score,
      quizzes,
      badges: BADGE_IDS.filter((badge) => earned.has(badge)),
      week: this.floor(week),
      tier: this.tierFor(score),
      retention: this.retentionOf(items),
      topic: this.topicStrength(items),
    };
  }

  quizSummary(
    items: RewardItem[],
    tourEvents: RewardEvent[],
    allEvents: RewardEvent[],
    since = 0,
  ): QuizRewardView {
    const current = tourEvents.filter((event) => event.at >= since);
    const answered = items.filter(
      (item) => item.attemptedAt !== undefined && item.attemptedAt >= since,
    ).length;
    const correct = items.filter(
      (item) => item.lastRating === 'got-it' || item.lastRating === 'shaky',
    ).length;
    const completed = current.some((event) => event.kind === 'quiz-complete');
    const skipped = current.some((event) => event.kind === 'skip') && !completed;
    const badges = new Set<BadgeId>();
    for (const event of current) {
      if (event.badge) {
        badges.add(event.badge);
      }
    }
    return {
      total: this.floor(allEvents.reduce((sum, event) => sum + this.eventPoints(event), 0)),
      quizzes: allEvents.filter((event) => event.kind === 'quiz-complete').length,
      badges: [...badges],
      earned: this.floor(current.reduce((sum, event) => sum + this.eventPoints(event), 0)),
      correct,
      answered,
      totalItems: items.length,
      completed,
      skipped,
    };
  }
}

export const pointsService = new PointsService();
