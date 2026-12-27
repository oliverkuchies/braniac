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

export type AnswerReward = {
  points: number;
  mood: 'happy' | 'sad';
  text: string;
};

export const CHECK_VERDICTS = ['correct', 'close', 'retry'] as const;

export type CheckVerdict = (typeof CHECK_VERDICTS)[number];

export type CheckFeedback = {
  pending: boolean;
  text?: string;
  verdict?: CheckVerdict;
  stale?: boolean;
  reward?: AnswerReward;
};

export type GlossaryEntry = { term: string; definition: string };

export const ACTIVITY_KINDS = ['order-flow', 'cloze', 'what-breaks', 'cost-check', 'sql-build'] as const;

export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export type ActivityNode = { id: string; label: string };

export type OrderFlowPayload = {
  nodes: ActivityNode[];
  edges: [string, string][];
  answer: string[];
};

export type ClozePayload = {
  code: string;
  answer: string;
  options?: string[];
};

export type WhatBreaksPayload = {
  code: string;
  change: string;
  answer: string;
};

export type CostCheckPayload = {
  code: string;
  answer: { time: string; space: string; n?: string };
};

export type SqlClause = {
  term: string;
  options?: string[];
  keywordOptions?: string[];
  answer?: string;
};

export type SqlBuildPayload = {
  answer: string;
  schema?: { table: string; columns: string[] }[];
  clauses?: SqlClause[];
};

export type QuizActivity = {
  id: string;
  prompt: string;
  concept?: string;
  step?: number;
  explain: string;
} & (
  | { kind: 'order-flow'; payload: OrderFlowPayload }
  | { kind: 'cloze'; payload: ClozePayload }
  | { kind: 'what-breaks'; payload: WhatBreaksPayload }
  | { kind: 'cost-check'; payload: CostCheckPayload }
  | { kind: 'sql-build'; payload: SqlBuildPayload }
);

export type TourSection = { title: string; kind?: SectionKind; summary?: string };

export type RecallQuestion = {
  question: string;
  answer: string;
  hint?: string;
  concept?: string;
  why?: string;
  step?: number;
};

export type RecallRating = 'got-it' | 'shaky' | 'missed';

export type StepCheckState = 'got-it' | 'shaky';

export type Complexity = { time?: string; space?: string; note?: string };

export type DiffLineKind = 'add' | 'del' | 'context' | 'gap';

export type DiffLine = { kind: DiffLineKind; text: string };

export type TourStep = {
  file: string;
  section?: number;
  line: number;
  endLine?: number;
  code?: string;
  source?: string;
  diff?: DiffLine[];
  remember?: string[];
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
  recall?: RecallQuestion[];
  activities?: QuizActivity[];
  continues?: boolean;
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
  activity?: { id: string; verdict: CheckVerdict };
  at: number;
};

export type Question = {
  id: string;
  tourId?: string;
  tourTitle?: string;
  question: string;
  file: string;
  line: number;
  endLine: number;
  recall?: {
    question: string;
    answer: string;
    model: string;
    rating: RecallRating;
    concept?: string;
  }[];
  activity?: {
    id: string;
    kind: string;
    prompt: string;
    model: string;
    why?: string;
    response: string;
    attempt: number;
  };
  asked?: string[];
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
