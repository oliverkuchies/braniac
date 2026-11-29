export const SECTION_KINDS = [
  'data',
  'api',
  'logic',
  'ui',
  'types',
  'tests',
  'tooling',
  'config',
  'docs',
  'other',
] as const;

export type SectionKind = (typeof SECTION_KINDS)[number];

export type PluginStatus = 'enabled' | 'disabled' | 'missing';

export type GlossaryEntry = { term: string; definition: string };

export type TourSection = { title: string; kind?: SectionKind; summary?: string };

export type Complexity = { time?: string; space?: string; note?: string };

export type TourStep = {
  file: string;
  section?: number;
  line: number;
  endLine?: number;
  code?: string;
  title?: string;
  what: string;
  explain?: string;
  complexity?: Complexity;
  note?: string;
  why?: string;
  take?: string;
  learn?: string;
  watch?: string;
};

export type Tour = {
  id: string;
  sessionId: string;
  title: string;
  cwd?: string;
  overview?: string;
  benefit?: string;
  question?: string;
  glossary?: GlossaryEntry[];
  createdAt: number;
  sections?: TourSection[];
  steps: TourStep[];
};

export type SessionMeta = {
  sessionId: string;
  cwd?: string;
  root?: string;
  title?: string;
  startedAt?: number;
  updatedAt?: number;
};

export type SavedExchange = {
  id: string;
  question?: string;
  answer?: string;
  file?: string;
  line?: number;
  endLine?: number;
  glossary?: GlossaryEntry[];
};

export type Answer = {
  id: string;
  text: string;
  file?: string;
  line?: number;
  endLine?: number;
  glossary?: GlossaryEntry[];
  at: number;
};

export type Question = {
  id: string;
  tourId?: string;
  question: string;
  file: string;
  line: number;
  endLine: number;
  step?: number;
  total?: number;
  code?: string;
  stepTitle?: string;
  section?: string;
  askedAt: number;
};

export type Position =
  | {
      tourId: string;
      step: number;
      total: number;
      file: string;
      line: number;
      endLine: number;
      code: string;
      title?: string;
      section?: string;
      updatedAt: number;
    }
  | { tourId: string; ended: true; updatedAt: number };
