import demo from '../../fixtures/demo/tour.json';
import type { Tour } from '../../shared/protocol';
import type { HistorySession } from '../../shared/historyTypes';
import { COMMANDS, sectionsOf } from '../../shared/model';
import type { CurrentStep, Exchange, GuideState } from '../../shared/model';
import { toProfile } from '../../shared/topics';
import type { Profile } from '../../shared/topics';
import { pointsService } from '../../shared/pointsService';
import type { GuideScene, SceneController } from './frame';

const sources = import.meta.glob('../../fixtures/demo/uploads-service/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const MINUTE = 60_000;
const NOW = Date.now();

const tour: Tour = {
  id: 'tour-demo',
  sessionId: 'session-demo',
  createdAt: NOW - 2 * MINUTE,
  title: demo.title,
  overview: demo.overview,
  glossary: demo.glossary,
  sections: demo.sections.map((section) => ({ ...section, kind: section.kind as NonNullable<Tour['sections']>[number]['kind'] })),
  steps: demo.steps,
};

const sections = sectionsOf(tour);

function source(file: string): string {
  const key = Object.keys(sources).find((path) => path.endsWith(`/uploads-service/${file}`));
  if (!key) {
    throw new Error(`The demo workspace has no ${file}`);
  }
  return sources[key];
}

function basename(file: string): string {
  return file.split('/').pop() ?? file;
}

function lines(line: number, endLine: number | undefined): string {
  return endLine && endLine > line ? `lines ${line}–${endLine}` : `line ${line}`;
}

function currentStep(index: number): CurrentStep {
  const step = tour.steps[index];
  const text = source(step.file).split('\n');
  return {
    title: step.title ?? basename(step.file),
    where: `${basename(step.file)} · ${lines(step.line, step.endLine)}`,
    what: step.what,
    explain: step.explain,
    complexity: step.complexity,
    note: step.note,
    code: text.slice(step.line - 1, step.endLine ?? step.line).join('\n'),
    language: 'typescript',
  };
}

export const demoExchanges: Exchange[] = demo.exchanges.map((exchange) => ({
  ...exchange,
  file: exchange.file,
  isPending: false,
  isStale: false,
}));

export const pendingExchange: Exchange = {
  id: 'q3',
  question: 'Should the delay include jitter?',
  isPending: true,
  isStale: false,
};

export function tourState(index: number, options: { exchanges?: Exchange[]; isReplay?: boolean } = {}): GuideState {
  return {
    tour: {
      sessionId: tour.sessionId,
      id: tour.id,
      isReplay: options.isReplay ?? false,
      createdAt: options.isReplay ? NOW - 26 * 60 * MINUTE : tour.createdAt,
      title: tour.title,
      overview: tour.overview,
      index,
      total: tour.steps.length,
      sections,
      steps: tour.steps.map((step) => ({
        title: step.title ?? basename(step.file),
        where: `${basename(step.file)} · ${lines(step.line, step.endLine)}`,
      })),
      current: currentStep(index),
    },
    exchanges: options.exchanges ?? [],
    glossary: tour.glossary ?? [],
    canAsk: true,
  };
}

export const idleState: GuideState = {
  exchanges: [],
  glossary: [],
  canAsk: false,
  points: {
    total: 24,
    quizzes: 3,
    badges: ['first-light', 'clean-sweep'],
    week: 9,
    tier: pointsService.tierFor(24),
    retention: { kept: 9, reviewed: 11, ratio: 9 / 11 },
    topic: { label: 'API', kept: 4, reviewed: 5 },
  },
};

export const demoProfile = toProfile({
  level: 'mid',
  goals: ['types', 'async', 'testing', 'errors'],
  focus: 'Getting fluent in NestJS',
  updatedAt: NOW,
}) as Profile;

const PROJECT = '/Users/dev/code/uploads-service';
const OTHER = '/Users/dev/code/billing-api';

function pastSession(
  sessionId: string,
  cwd: string,
  title: string,
  tours: [id: string, title: string, minutesAgo: number, steps: number, questions: number][],
): HistorySession {
  const entries = tours.map(([id, tourTitle, minutesAgo, stepCount, questionCount]) => ({
    sessionId,
    id,
    title: tourTitle,
    createdAt: NOW - minutesAgo * MINUTE,
    stepCount,
    questionCount,
    sections: [],
  }));
  const relative = cwd.startsWith(`${PROJECT}/`) ? cwd.slice(PROJECT.length + 1) : undefined;
  return {
    key: `${sessionId}:${cwd}`,
    sessionId,
    cwd,
    folder: cwd === PROJECT ? 'uploads-service' : (relative ?? cwd.split('/').slice(-2).join('/')),
    isInProject: cwd === PROJECT || relative !== undefined,
    title,
    startedAt: Math.min(...entries.map((entry) => entry.createdAt)),
    updatedAt: Math.max(...entries.map((entry) => entry.createdAt)),
    tours: entries,
  };
}

export const demoHistory: HistorySession[] = [
  pastSession('session-demo', PROJECT, 'Uploads fail on flaky hotel wifi. Retry them with backoff and never send a finished file twice', [
    ['tour-demo', tour.title, 2, 6, 2],
    ['tour-2', 'Upload progress events', 31, 4, 0],
  ]),
  pastSession('session-demo', `${PROJECT}/packages/web`, 'Uploads fail on flaky hotel wifi. Retry them with backoff and never send a finished file twice', [
    ['tour-5', 'Retry toast in the upload list', 18, 3, 1],
  ]),
  pastSession('session-4', OTHER, 'Invoices round VAT per line instead of per total', [
    ['tour-6', 'Round VAT on the invoice total', 95, 5, 0],
  ]),
  pastSession('session-2', PROJECT, 'Add a lint rule that enforces the law of Demeter in the API', [
    ['tour-3', 'Law of Demeter lint rule', 26 * 60, 5, 1],
  ]),
  pastSession('session-5', OTHER, 'Stripe webhooks retry forever on a 409', [
    ['tour-7', 'Treat 409 as delivered', 2 * 24 * 60, 4, 2],
  ]),
].sort((a, b) => b.updatedAt - a.updatedAt);

export const homeView = (profile: Profile | undefined) => ({ profile, isOnboarding: false, isEditing: false });

export const tourController: SceneController = (message, scene) => {
  const current = scene.state.tour;
  if (!current) {
    return undefined;
  }
  const go = (index: number) =>
    index >= 0 && index < current.total
      ? { ...scene, state: { ...tourState(index, { exchanges: scene.state.exchanges, isReplay: current.isReplay }) } }
      : undefined;
  if (message.type === 'goto' && typeof message.index === 'number') {
    return go(message.index);
  }
  if (message.type === 'command' && message.command === COMMANDS.next) {
    return go(current.index + 1);
  }
  if (message.type === 'command' && message.command === COMMANDS.prev) {
    return go(current.index - 1);
  }
  if (message.type === 'command' && message.command === COMMANDS.end) {
    return { ...scene, state: idleState };
  }
  return undefined;
};

export const onboardingController: SceneController = (message, scene) => {
  if (message.type === 'saveProfile') {
    return { ...scene, view: homeView(toProfile({ ...message, updatedAt: Date.now() })) };
  }
  if (message.type === 'skipOnboarding' || message.type === 'cancelProfile') {
    return { ...scene, view: homeView(scene.view.isEditing ? scene.view.profile : undefined) };
  }
  if (message.type === 'editProfile') {
    return { ...scene, view: { ...scene.view, isEditing: true } };
  }
  return undefined;
};

export const demoDiagram = demo.overview.slice(demo.overview.indexOf('flowchart'), demo.overview.lastIndexOf('```')).trim();

export function scene(state: GuideState, view = homeView(demoProfile), history = demoHistory): GuideScene {
  return { state, history, view };
}
