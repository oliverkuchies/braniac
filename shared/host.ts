import type { GlossaryEntry, PluginStatus, StepCheckState, Tour } from './protocol';
import type { PointsView } from './pointsService';
import type { CurrentStep, Exchange, GuideState, QueuedTour, RecallState } from './model';
import { sectionsOf } from './model';
import { mergeGlossary } from './tourExchanges';
import type { Profile } from './topics';
import { toProfile } from './topics';
import type { HistoryScope, HistoryView, Markdown, ProfileView } from './guideHtml';
import { historyView, renderState } from './guideHtml';
import type { HistorySession } from './historyTypes';
import { basename, oneBasedLabel, stepTitle } from './labels';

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

export function buildGuide(payload: GuidePayload): GuideModel {
  const tour = payload.tour && Array.isArray(payload.tour.steps) && payload.tour.steps.length > 0 ? payload.tour : undefined;
  const exchanges = Array.isArray(payload.exchanges) ? payload.exchanges : [];
  const profile = toProfile(payload.profile);
  const isEditing = payload.isEditingProfile === true;
  const isOnboarding = !payload.onboardingDismissed && !profile && !tour && !isEditing;
  const view: ProfileView = { profile, isOnboarding, isEditing };
  const history = historyView(
    Array.isArray(payload.history) ? payload.history : [],
    payload.historyScope === 'all' ? 'all' : 'project',
    typeof payload.historyPage === 'number' ? payload.historyPage : 0,
  );
  const index = tour ? Math.max(0, Math.min(payload.index ?? 0, tour.steps.length - 1)) : 0;
  const state: GuideState = {
    tour: tour && {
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
      sections: sectionsOf(tour),
      steps: tour.steps.map((step, stepIndex) => ({
        title: stepTitle(step),
        where: `${basename(step.file)} · ${oneBasedLabel(step.line, step.endLine)}`,
        check: payload.checks?.[String(stepIndex)],
      })),
      current: payload.current,
    },
    exchanges,
    questionsPage: typeof payload.questionsPage === 'number' ? payload.questionsPage : 0,
    glossary: mergeGlossary(tour?.glossary, exchanges),
    askContext: payload.askContext,
    canAsk: payload.canAsk === true,
    queued: Array.isArray(payload.queued) ? payload.queued : [],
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
