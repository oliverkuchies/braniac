import demo from '../../fixtures/demo/tour.json';
import type { HistorySession } from '../../shared/historyTypes';
import type { CurrentStep, Exchange, GuideState } from '../../shared/model';
import { COMMANDS, sectionsOf } from '../../shared/model';
import { pointsService } from '../../shared/pointsService';
import type { Tour } from '../../shared/protocol';
import type { Profile } from '../../shared/topics';
import { toProfile } from '../../shared/topics';
import type { GuideScene, SceneController, WebviewMessage } from './frame';

const sources = import.meta.glob('../../fixtures/demo/uploads-service/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const MINUTE = 60_000;
const NOW = Date.now();
const DEMO_SESSION_ID = 'session-demo';
const FLAKY_WIFI_TITLE =
  'Uploads fail on flaky hotel wifi. Retry them with backoff and never send a finished file twice';

const tour: Tour = {
  id: 'tour-demo',
  sessionId: DEMO_SESSION_ID,
  createdAt: NOW - 2 * MINUTE,
  title: demo.title,
  overview: demo.overview,
  glossary: demo.glossary,
  sections: demo.sections.map((section) => ({
    ...section,
    kind: section.kind as NonNullable<Tour['sections']>[number]['kind'],
  })),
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
  if (endLine && endLine > line) {
    return `lines ${line}–${endLine}`;
  }
  return `line ${line}`;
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

type TourStateOptions = { exchanges?: Exchange[]; isReplay?: boolean };

function tourCreatedAt(isReplay: boolean): number {
  if (isReplay) {
    return NOW - 26 * 60 * MINUTE;
  }
  return tour.createdAt;
}

export function tourState(index: number, options: TourStateOptions = {}): GuideState {
  const isReplay = options.isReplay ?? false;
  return {
    tour: {
      sessionId: tour.sessionId,
      id: tour.id,
      isReplay,
      createdAt: tourCreatedAt(isReplay),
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

type PastTour = [id: string, title: string, minutesAgo: number, steps: number, questions: number];

type PastSessionInput = {
  sessionId: string;
  cwd: string;
  title: string;
  tours: PastTour[];
};

function sessionFolder(cwd: string, relative: string | undefined): string {
  if (cwd === PROJECT) {
    return 'uploads-service';
  }
  if (relative !== undefined) {
    return relative;
  }
  return cwd.split('/').slice(-2).join('/');
}

function pastSession({ sessionId, cwd, title, tours }: PastSessionInput): HistorySession {
  const entries = tours.map(([id, tourTitle, minutesAgo, stepCount, questionCount]) => ({
    sessionId,
    id,
    title: tourTitle,
    createdAt: NOW - minutesAgo * MINUTE,
    stepCount,
    questionCount,
    sections: [],
  }));
  let relative: string | undefined;
  if (cwd.startsWith(`${PROJECT}/`)) {
    relative = cwd.slice(PROJECT.length + 1);
  }
  const createdTimes = entries.map((entry) => entry.createdAt);
  return {
    key: `${sessionId}:${cwd}`,
    sessionId,
    cwd,
    folder: sessionFolder(cwd, relative),
    isInProject: cwd === PROJECT || relative !== undefined,
    title,
    startedAt: Math.min(...createdTimes),
    updatedAt: Math.max(...createdTimes),
    tours: entries,
  };
}

export const demoHistory: HistorySession[] = [
  pastSession({
    sessionId: DEMO_SESSION_ID,
    cwd: PROJECT,
    title: FLAKY_WIFI_TITLE,
    tours: [
      ['tour-demo', tour.title, 2, 6, 2],
      ['tour-2', 'Upload progress events', 31, 4, 0],
    ],
  }),
  pastSession({
    sessionId: DEMO_SESSION_ID,
    cwd: `${PROJECT}/packages/web`,
    title: FLAKY_WIFI_TITLE,
    tours: [['tour-5', 'Retry toast in the upload list', 18, 3, 1]],
  }),
  pastSession({
    sessionId: 'session-4',
    cwd: OTHER,
    title: 'Invoices round VAT per line instead of per total',
    tours: [['tour-6', 'Round VAT on the invoice total', 95, 5, 0]],
  }),
  pastSession({
    sessionId: 'session-2',
    cwd: PROJECT,
    title: 'Add a lint rule that enforces the law of Demeter in the API',
    tours: [['tour-3', 'Law of Demeter lint rule', 26 * 60, 5, 1]],
  }),
  pastSession({
    sessionId: 'session-5',
    cwd: OTHER,
    title: 'Stripe webhooks retry forever on a 409',
    tours: [['tour-7', 'Treat 409 as delivered', 2 * 24 * 60, 4, 2]],
  }),
].sort((a, b) => b.updatedAt - a.updatedAt);

export const homeView = (profile: Profile | undefined) => ({ profile, isOnboarding: false, isEditing: false });

type CurrentTour = NonNullable<GuideState['tour']>;

function goToStep(scene: GuideScene, current: CurrentTour, index: number): GuideScene | undefined {
  if (index < 0 || index >= current.total) {
    return undefined;
  }
  const nextState = tourState(index, { exchanges: scene.state.exchanges, isReplay: current.isReplay });
  return { ...scene, state: { ...nextState } };
}

function commandTarget(command: unknown, index: number): number | undefined {
  if (command === COMMANDS.next) {
    return index + 1;
  }
  if (command === COMMANDS.prev) {
    return index - 1;
  }
  return undefined;
}

function requestedIndex(message: WebviewMessage, current: CurrentTour): number | undefined {
  if (message.type === 'goto' && typeof message.index === 'number') {
    return message.index;
  }
  if (message.type === 'command') {
    return commandTarget(message.command, current.index);
  }
  return undefined;
}

export const tourController: SceneController = (message, scene) => {
  const current = scene.state.tour;
  if (!current) {
    return undefined;
  }
  if (message.type === 'command' && message.command === COMMANDS.end) {
    return { ...scene, state: idleState };
  }
  const target = requestedIndex(message, current);
  if (target === undefined) {
    return undefined;
  }
  return goToStep(scene, current, target);
};

function keptProfile(scene: GuideScene): Profile | undefined {
  if (scene.view.isEditing) {
    return scene.view.profile;
  }
  return undefined;
}

export const onboardingController: SceneController = (message, scene) => {
  if (message.type === 'saveProfile') {
    const profile = toProfile({ ...message, updatedAt: Date.now() });
    const view = homeView(profile);
    return { ...scene, view };
  }
  if (message.type === 'skipOnboarding' || message.type === 'cancelProfile') {
    const profile = keptProfile(scene);
    const view = homeView(profile);
    return { ...scene, view };
  }
  if (message.type === 'editProfile') {
    return { ...scene, view: { ...scene.view, isEditing: true } };
  }
  return undefined;
};

const diagramStart = demo.overview.indexOf('flowchart');
const diagramEnd = demo.overview.lastIndexOf('```');

export const demoDiagram = demo.overview.slice(diagramStart, diagramEnd).trim();

export function scene(state: GuideState, view = homeView(demoProfile), history = demoHistory): GuideScene {
  return { state, history, view };
}
