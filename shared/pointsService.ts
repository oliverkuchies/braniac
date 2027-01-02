import type { AnswerReward, RecallRating, SectionKind } from './protocol';

const QUIZ_COMPLETE_KIND = 'quiz-complete';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export const REWARD_POINTS = {
  gotIt: 3,
  shaky: 1,
  missed: 0,
  quizComplete: 2,
  cleanSweep: 3,
  skip: 0,
} as const;

export const REWARD_KINDS = ['answer', 'miss', QUIZ_COMPLETE_KIND, 'skip', 'badge'] as const;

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
  {
    id: 'polyglot',
    label: 'Polyglot',
    at: 200,
    description: 'Fluent across many topics.',
  },
  {
    id: 'scholar',
    label: 'Scholar',
    at: 320,
    description: 'Deep recall on demand, across topics.',
  },
  {
    id: 'sage',
    label: 'Sage',
    at: 500,
    description: 'Teaching-grade mastery of what you know.',
  },
  {
    id: 'oracle',
    label: 'Oracle',
    at: 760,
    description: 'Instinct-level recall.',
  },
] as const;

export type Tier = (typeof TIERS)[number];

export type TierId = Tier['id'];

const PRESTIGE_DESCRIPTION = 'Another lap around everything you have learned.';

function roman(value: number): string {
  const numerals: Array<[number, string]> = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let remaining = value;
  let output = '';
  for (const [amount, glyph] of numerals) {
    while (remaining >= amount) {
      output += glyph;
      remaining -= amount;
    }
  }
  return output;
}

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
  topics?: TopicStrength[];
};

type TopicBucket = {
  kept: number;
  reviewed: number;
};

type NextViewInput = {
  currentAt: number;
  nextLabel: string;
  nextAt: number;
  score: number;
};

function compareTopics(a: TopicStrength, b: TopicStrength): number {
  const ratioA = a.kept / a.reviewed;
  const ratioB = b.kept / b.reviewed;
  if (ratioA !== ratioB) {
    return ratioB - ratioA;
  }
  if (a.reviewed !== b.reviewed) {
    return b.reviewed - a.reviewed;
  }
  if (a.label === b.label) {
    return 0;
  }
  if (a.label < b.label) {
    return -1;
  }
  return 1;
}

type EventTally = {
  total: number;
  quizzes: number;
  week: number;
  earned: Set<BadgeId>;
  weekStart: number;
};

function topicKind(item: RewardItem): SectionKind | undefined {
  if (item.attemptedAt === undefined) {
    return undefined;
  }
  const kind = item.sectionKind;
  if (!kind) {
    return undefined;
  }
  if (kind === 'other') {
    return undefined;
  }
  return kind;
}

function isAnsweredSince(item: RewardItem, since: number): boolean {
  if (item.attemptedAt === undefined) {
    return false;
  }
  return item.attemptedAt >= since;
}

function isSkipEvent(event: RewardEvent): boolean {
  return event.kind === 'skip';
}

function resolveSince(since: number | undefined): number {
  if (since === undefined) {
    return 0;
  }
  return since;
}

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
    const rawPoints = this.pointsForRating(rating);
    const points = this.floor(rawPoints);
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
    let suffixPart = '';
    if (suffix) {
      suffixPart = `:${suffix}`;
    }
    return `badge:${badge}${suffixPart}`;
  }

  tierFor(total: number): TierView {
    const score = this.floor(total);
    const top = TIERS[TIERS.length - 1];
    if (score >= top.at) {
      return this.prestigeTierView(score);
    }
    let index = 0;
    for (let candidate = 0; candidate < TIERS.length - 1; candidate += 1) {
      if (score >= TIERS[candidate].at) {
        index = candidate;
      }
    }
    const tier = TIERS[index];
    const next = TIERS[index + 1];
    return {
      id: tier.id,
      label: tier.label,
      description: tier.description,
      at: tier.at,
      next: this.nextView({ currentAt: tier.at, nextLabel: next.label, nextAt: next.at, score }),
    };
  }

  retentionOf(items: RewardItem[]): RetentionView | undefined {
    const reviewed = items.filter((item) => item.attemptedAt !== undefined);
    if (reviewed.length === 0) {
      return undefined;
    }
    const kept = reviewed.filter((item) => this.isKept(item)).length;
    return { kept, reviewed: reviewed.length, ratio: kept / reviewed.length };
  }

  topicStrength(items: RewardItem[]): TopicStrength | undefined {
    return this.topicStrengths(items)[0];
  }

  topicStrengths(items: RewardItem[]): TopicStrength[] {
    const totals = new Map<SectionKind, TopicBucket>();
    for (const item of items) {
      this.addTopicItem(totals, item);
    }
    const strengths: TopicStrength[] = [];
    for (const [kind, bucket] of totals) {
      if (bucket.reviewed < 2) {
        continue;
      }
      strengths.push({ label: SECTION_LABELS[kind], kept: bucket.kept, reviewed: bucket.reviewed });
    }
    strengths.sort(compareTopics);
    return strengths;
  }

  summary(events: RewardEvent[], now = Date.now(), items: RewardItem[] = []): PointsView {
    const tally = this.tallyEvents(events, now);
    const score = this.floor(tally.total);
    const badges = BADGE_IDS.filter((badge) => tally.earned.has(badge));
    const topics = this.topicStrengths(items);
    return {
      total: score,
      quizzes: tally.quizzes,
      badges,
      week: this.floor(tally.week),
      tier: this.tierFor(score),
      retention: this.retentionOf(items),
      topic: topics[0],
      topics,
    };
  }

  quizSummary(
    items: RewardItem[],
    tourEvents: RewardEvent[],
    ...rest: [allEvents: RewardEvent[], since?: number]
  ): QuizRewardView {
    const allEvents = rest[0];
    const since = resolveSince(rest[1]);
    const current = tourEvents.filter((event) => event.at >= since);
    const answered = items.filter((item) => isAnsweredSince(item, since)).length;
    const correct = items.filter((item) => this.isCorrectItem(item)).length;
    const completed = current.some((event) => event.kind === QUIZ_COMPLETE_KIND);
    let skipped = false;
    if (!completed) {
      skipped = current.some(isSkipEvent);
    }
    const badges = new Set<BadgeId>();
    for (const event of current) {
      if (event.badge) {
        badges.add(event.badge);
      }
    }
    const allPoints = this.sumEventPoints(allEvents);
    const earnedPoints = this.sumEventPoints(current);
    const quizzes = allEvents.filter((event) => event.kind === QUIZ_COMPLETE_KIND).length;
    return {
      total: this.floor(allPoints),
      quizzes,
      badges: Array.from(badges),
      earned: this.floor(earnedPoints),
      correct,
      answered,
      totalItems: items.length,
      completed,
      skipped,
    };
  }

  private prestigeTierView(score: number): TierView {
    const top = TIERS[TIERS.length - 1];
    const before = TIERS[TIERS.length - 2];
    const span = top.at - before.at;
    const cycle = Math.floor((score - top.at) / span);
    const at = top.at + cycle * span;
    let label: string = top.label;
    let description: string = top.description;
    if (cycle > 0) {
      label = `${top.label} ${roman(cycle + 1)}`;
      description = PRESTIGE_DESCRIPTION;
    }
    const next = this.nextView({
      currentAt: at,
      nextLabel: `${top.label} ${roman(cycle + 2)}`,
      nextAt: at + span,
      score,
    });
    return {
      id: top.id,
      label,
      description,
      at,
      next,
    };
  }

  private nextView(input: NextViewInput): TierView['next'] {
    const { currentAt, nextLabel, nextAt, score } = input;
    let progress = 0;
    if (nextAt > currentAt) {
      const ratio = (score - currentAt) / (nextAt - currentAt);
      const low = Math.max(0, ratio);
      progress = Math.min(1, low);
    }
    return {
      label: nextLabel,
      at: nextAt,
      remaining: nextAt - score,
      progress,
    };
  }

  private isKept(item: RewardItem): boolean {
    const rating = item.lastRating;
    if (!rating) {
      return false;
    }
    return this.isCorrectRating(rating);
  }

  private isCorrectItem(item: RewardItem): boolean {
    const rating = item.lastRating;
    if (!rating) {
      return false;
    }
    return rating === 'got-it' || rating === 'shaky';
  }

  private addTopicItem(totals: Map<SectionKind, TopicBucket>, item: RewardItem): void {
    const kind = topicKind(item);
    if (!kind) {
      return;
    }
    let bucket = totals.get(kind);
    if (!bucket) {
      bucket = { kept: 0, reviewed: 0 };
    }
    bucket.reviewed += 1;
    if (this.isKept(item)) {
      bucket.kept += 1;
    }
    totals.set(kind, bucket);
  }

  private tallyEvents(events: RewardEvent[], now: number): EventTally {
    const tally: EventTally = {
      total: 0,
      quizzes: 0,
      week: 0,
      earned: new Set<BadgeId>(),
      weekStart: now - WEEK_MS,
    };
    for (const event of events) {
      this.addEvent(tally, event);
    }
    return tally;
  }

  private addEvent(tally: EventTally, event: RewardEvent): void {
    const points = this.eventPoints(event);
    tally.total += points;
    if (event.kind === QUIZ_COMPLETE_KIND) {
      tally.quizzes += 1;
    }
    if (event.badge) {
      tally.earned.add(event.badge);
    }
    if (event.at >= tally.weekStart) {
      tally.week += points;
    }
  }

  private sumEventPoints(events: RewardEvent[]): number {
    let sum = 0;
    for (const event of events) {
      sum += this.eventPoints(event);
    }
    return sum;
  }
}

export const pointsService = new PointsService();
