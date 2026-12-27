import type { PointsView, QuizRewardView } from './pointsService';
import type {
  ActivityNode,
  AnswerReward,
  CheckFeedback,
  Complexity,
  DiffLine,
  GlossaryEntry,
  RecallRating,
  SectionKind,
  SqlClause,
  StepCheckState,
  Tour,
  TourSection,
  TourStep,
} from './protocol';
import { SECTION_KINDS } from './protocol';
import type { RecallView } from './recall';

export { SECTION_KINDS };
export type { SectionKind };

export const COMMANDS = {
  next: 'braniac.tour.next',
  prev: 'braniac.tour.prev',
  ask: 'braniac.tour.ask',
  end: 'braniac.tour.end',
  menu: 'braniac.tour.menu',
  guide: 'braniac.tour.guide',
  jump: 'braniac.tour.jump',
  history: 'braniac.history',
  editProfile: 'braniac.profile.edit',
} as const;

export const GUIDE_VIEW_ID = 'braniac.guide';
export const TOUR_ACTIVE_CONTEXT = 'braniac.tourActive';

export type Exchange = {
  id: string;
  sessionId?: string;
  question?: string;
  answer?: string;
  file?: string;
  line?: number;
  endLine?: number;
  step?: number;
  isPending: boolean;
  isStale: boolean;
  glossary?: GlossaryEntry[];
};

export type QueuedTour = {
  id: string;
  sessionId: string;
  title: string;
};

export type CurrentStep = {
  title: string;
  where: string;
  what: string;
  explain?: string;
  complexity?: Complexity;
  note?: string;
  why?: string;
  take?: string;
  learn?: string;
  watch?: string;
  code: string;
  diff?: DiffLine[];
  remember?: string[];
  check?: StepCheckState;
  quickCheck?: RecallView;
  language: string;
};

export type GuideSection = {
  title: string;
  kind: SectionKind;
  summary?: string;
  start: number;
  count: number;
};

export type ActivityFeedback = CheckFeedback;

export type ActivityView = {
  id: string;
  recallId: string;
  prompt: string;
  concept?: string;
  step?: number;
  explain: string;
  where?: string;
  code?: string;
  lastRating?: RecallRating;
  lastAnswer?: string;
  attempts?: number;
  checked?: boolean;
  feedback?: ActivityFeedback;
  reward?: AnswerReward;
} & (
  | {
      kind: 'order-flow';
      payload: {
        nodes: ActivityNode[];
        edges: [string, string][];
        answer: string[];
        start: string[];
      };
    }
  | { kind: 'cloze'; payload: { code: string; answer: string; options?: string[] } }
  | { kind: 'what-breaks'; payload: { code: string; change: string; answer: string } }
  | {
      kind: 'cost-check';
      payload: {
        code: string;
        answer: { time: string; space: string; n?: string };
        timeOptions: string[];
        spaceOptions: string[];
      };
    }
  | {
      kind: 'sql-build';
      payload: {
        answer: string;
        schema?: { table: string; columns: string[] }[];
        clauses: SqlClause[];
      };
    }
);

export type RecallState = {
  active: boolean;
  mode: 'tour';
  title?: string;
  goal?: string;
  items: RecallView[];
  activities?: ActivityView[];
  feedback?: { pending: boolean; text?: string };
  reward?: QuizRewardView;
  result?: boolean;
};

function tourSections(tour: Tour): TourSection[] {
  if (Array.isArray(tour.sections)) {
    return tour.sections;
  }
  return [];
}

function sectionForStep(defined: TourSection[], step: TourStep): TourSection | undefined {
  if (typeof step.section !== 'number') {
    return undefined;
  }
  return defined[step.section];
}

function sectionTitle(section: TourSection | undefined): string {
  if (typeof section?.title === 'string') {
    const trimmed = section.title.trim();
    if (trimmed !== '') {
      return trimmed;
    }
  }
  return 'Other';
}

function sectionKind(section: TourSection | undefined): SectionKind {
  const kind = SECTION_KINDS.find((candidate) => candidate === section?.kind);
  return kind ?? 'other';
}

function sectionSummary(section: TourSection | undefined): string | undefined {
  if (typeof section?.summary === 'string') {
    return section.summary;
  }
  return undefined;
}

export function sectionsOf(tour: Tour): GuideSection[] {
  const defined = tourSections(tour);
  if (defined.length === 0) {
    return [];
  }
  const runs: GuideSection[] = [];
  tour.steps.forEach((step, index) => {
    const section = sectionForStep(defined, step);
    const last = runs[runs.length - 1];
    const previous = tour.steps[index - 1];
    if (last && previous?.section === step.section) {
      last.count += 1;
      return;
    }
    runs.push({
      title: sectionTitle(section),
      kind: sectionKind(section),
      summary: sectionSummary(section),
      start: index,
      count: 1,
    });
  });
  return runs;
}

export function sectionAt(sections: GuideSection[], index: number): GuideSection | undefined {
  return sections.find((section) => index >= section.start && index < section.start + section.count);
}

export type GuideState = {
  tour?: {
    sessionId: string;
    id: string;
    isReplay: boolean;
    createdAt: number;
    title: string;
    overview?: string;
    benefit?: string;
    question?: string;
    index: number;
    total: number;
    sections: GuideSection[];
    steps: { title: string; where: string; check?: StepCheckState }[];
    current?: CurrentStep;
  };
  exchanges: Exchange[];
  questionsPage?: number;
  glossary: GlossaryEntry[];
  askContext?: string;
  canAsk: boolean;
  queued?: QueuedTour[];
  recall?: RecallState;
  points?: PointsView;
  refreshing?: boolean;
};

function complexityPart(label: string, value: string | undefined): string {
  if (typeof value !== 'string') {
    return '';
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  return `${label} ${trimmed}`;
}

export function bigO(complexity: Complexity | undefined): string {
  const time = complexityPart('time', complexity?.time);
  const space = complexityPart('space', complexity?.space);
  const parts = [time, space].filter(Boolean);
  return parts.join(' · ');
}
