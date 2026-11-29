import { SECTION_KINDS } from './protocol';
import type { Complexity, GlossaryEntry, SectionKind, Tour } from './protocol';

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
  question?: string;
  answer?: string;
  file?: string;
  line?: number;
  endLine?: number;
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
  language: string;
};

export type GuideSection = {
  title: string;
  kind: SectionKind;
  summary?: string;
  start: number;
  count: number;
};

export function sectionsOf(tour: Tour): GuideSection[] {
  const defined = Array.isArray(tour.sections) ? tour.sections : [];
  if (defined.length === 0) {
    return [];
  }
  const runs: GuideSection[] = [];
  tour.steps.forEach((step, index) => {
    const section =
      typeof step.section === 'number' ? defined[step.section] : undefined;
    const title = typeof section?.title === 'string' && section.title.trim() !== '' ? section.title.trim() : 'Other';
    const last = runs[runs.length - 1];
    if (last && tour.steps[index - 1]?.section === step.section) {
      last.count += 1;
      return;
    }
    runs.push({
      title,
      kind: SECTION_KINDS.find((kind) => kind === section?.kind) ?? 'other',
      summary: typeof section?.summary === 'string' ? section.summary : undefined,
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
    steps: { title: string; where: string }[];
    current?: CurrentStep;
  };
  exchanges: Exchange[];
  glossary: GlossaryEntry[];
  askContext?: string;
  canAsk: boolean;
  queued?: QueuedTour[];
};

export function bigO(complexity: Complexity | undefined): string {
  const parts = [
    typeof complexity?.time === 'string' && complexity.time.trim() ? `time ${complexity.time.trim()}` : '',
    typeof complexity?.space === 'string' && complexity.space.trim() ? `space ${complexity.space.trim()}` : '',
  ].filter(Boolean);
  return parts.join(' · ');
}
