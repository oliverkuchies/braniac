import type { HistoryScope, HistoryView, Markdown, ProfileView } from './guideHtml';
import { historyView, renderState } from './guideHtml';
import type { HistorySession } from './historyTypes';
import { basename, oneBasedLabel, stepTitle } from './labels';
import type { CurrentStep, Exchange, GuideState, QueuedTour, RecallState } from './model';
import { sectionsOf } from './model';
import type { PointsView } from './pointsService';
import type { GlossaryEntry, PluginStatus, StepCheckState, Tour, TourStep } from './protocol';
import type { Profile } from './topics';
import { toProfile } from './topics';
import { mergeGlossary } from './tourExchanges';

export type GuidePayload = {
  tour?: Tour;
  index?: number;
  current?: CurrentStep;
  isReplay?: boolean;
  exchanges?: Exchange[];
  questionsPage?: number;
  canAsk?: boolean;
  askContext?: string;
  profile?: unknown;
  onboardingDismissed?: boolean;
  isEditingProfile?: boolean;
  history?: HistorySession[];
  historyScope?: HistoryScope;
  historyPage?: number;
  plugin?: PluginStatus;
  queued?: QueuedTour[];
  recall?: RecallState;
  checks?: Record<string, StepCheckState>;
  points?: PointsView;
  refreshing?: boolean;
};

export type GuideModel = {
  state: GuideState;
  view: ProfileView;
  history: HistoryView;
  profile: Profile | undefined;
  plugin: PluginStatus | undefined;
};

type TourStepView = {
  title: string;
  where: string;
  check?: StepCheckState;
};

function resolveTour(payload: GuidePayload): Tour | undefined {
  const tour = payload.tour;
  if (!tour) {
    return undefined;
  }
  if (!Array.isArray(tour.steps)) {
    return undefined;
  }
  if (tour.steps.length === 0) {
    return undefined;
  }
  return tour;
}

function resolveExchanges(payload: GuidePayload): Exchange[] {
  if (Array.isArray(payload.exchanges)) {
    return payload.exchanges;
  }
  return [];
}

function resolveHistory(payload: GuidePayload): HistoryView {
  let history: HistorySession[] = [];
  if (Array.isArray(payload.history)) {
    history = payload.history;
  }
  let scope: HistoryScope = 'project';
  if (payload.historyScope === 'all') {
    scope = 'all';
  }
  let page = 0;
  if (typeof payload.historyPage === 'number') {
    page = payload.historyPage;
  }
  return historyView(history, scope, page);
}

function resolveIndex(payload: GuidePayload, tour: Tour | undefined): number {
  if (!tour) {
    return 0;
  }
  const raw = payload.index ?? 0;
  const last = tour.steps.length - 1;
  const clamped = Math.min(raw, last);
  return Math.max(0, clamped);
}

function resolveQuestionsPage(payload: GuidePayload): number {
  if (typeof payload.questionsPage === 'number') {
    return payload.questionsPage;
  }
  return 0;
}

function resolveQueued(payload: GuidePayload): QueuedTour[] {
  if (Array.isArray(payload.queued)) {
    return payload.queued;
  }
  return [];
}

function isOnboarding(payload: GuidePayload, profile: Profile | undefined, tour: Tour | undefined): boolean {
  if (payload.onboardingDismissed) {
    return false;
  }
  if (profile) {
    return false;
  }
  if (tour) {
    return false;
  }
  return payload.isEditingProfile !== true;
}

function buildStepView(step: TourStep, stepIndex: number, checks: GuidePayload['checks']): TourStepView {
  const file = basename(step.file);
  const label = oneBasedLabel(step.line, step.endLine);
  return {
    title: stepTitle(step),
    where: `${file} · ${label}`,
    check: checks?.[String(stepIndex)],
  };
}

function buildTourState(payload: GuidePayload, tour: Tour | undefined, index: number): GuideState['tour'] {
  if (!tour) {
    return undefined;
  }
  const sections = sectionsOf(tour);
  const steps = tour.steps.map((step, stepIndex) => buildStepView(step, stepIndex, payload.checks));
  return {
    sessionId: tour.sessionId,
    id: tour.id,
    isReplay: payload.isReplay === true,
    createdAt: tour.createdAt,
    title: tour.title,
    overview: tour.overview,
    benefit: tour.benefit,
    question: tour.question,
    index,
    total: tour.steps.length,
    sections,
    steps,
    current: payload.current,
  };
}

export function buildGuide(payload: GuidePayload): GuideModel {
  const tour = resolveTour(payload);
  const exchanges = resolveExchanges(payload);
  const profile = toProfile(payload.profile);
  const isEditing = payload.isEditingProfile === true;
  const onboarding = isOnboarding(payload, profile, tour);
  const view: ProfileView = { profile, isOnboarding: onboarding, isEditing };
  const history = resolveHistory(payload);
  const index = resolveIndex(payload, tour);
  const tourState = buildTourState(payload, tour, index);
  const state: GuideState = {
    tour: tourState,
    exchanges,
    questionsPage: resolveQuestionsPage(payload),
    glossary: mergeGlossary(tour?.glossary, exchanges),
    askContext: payload.askContext,
    canAsk: payload.canAsk === true,
    queued: resolveQueued(payload),
    recall: payload.recall,
    points: payload.points,
    refreshing: payload.refreshing === true,
  };
  return { state, view, history, profile, plugin: payload.plugin };
}

export type RenderedGuide = GuideModel & { html: string; glossary: GlossaryEntry[] };

export async function renderGuide(md: Markdown, payload: GuidePayload): Promise<RenderedGuide> {
  const model = buildGuide(payload);
  const html = await renderState(md, model.state, model.history, model.view);
  return { ...model, html, glossary: model.state.glossary };
}
