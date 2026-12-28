import * as fs from 'fs/promises';

import type { CliTheme } from '../shared/cli/theme';
import type { HistoryScope } from '../shared/guideHtml';
import type { GuidePayload } from '../shared/host';
import { basename, lineLabel, stepTitle } from '../shared/labels';
import { LearningStore } from '../shared/learningStore';
import type { CurrentStep, Exchange } from '../shared/model';
import { sectionAt, sectionsOf } from '../shared/model';
import type { Answer, PluginStatus, Position, Question, StepCheckState, Tour } from '../shared/protocol';
import { type CoachAnchor, QuizSession } from '../shared/quizSession';
import { isStepCheckState } from '../shared/recall';
import { quizSettingsOf } from '../shared/topics';
import { TourExchanges } from '../shared/tourExchanges';
import { freshTours, isFreshTour, takeFreshTour } from '../shared/tourQueue';
import { refreshTourSteps, sameFile } from '../shared/tourRefresh';
import { isSafeId, readJson, writeJson } from './bridge';
import type { CliState } from './cliState';
import { readCliState, writeCliState } from './cliState';
import { resolveStep, whereLabel } from './files';
import { HistoryStore, isInWorkspace } from './history';
import { historyFile, LEARNING_FILE, sessionFile, SESSIONS_ROOT } from './paths';
import { ProfileStore } from './profileStore';

const POLL_MS = 750;
const REFRESH_DEBOUNCE_MS = 450;
const REFRESH_MIN_MS = 650;
const QUESTION_FILE = 'question.json';
const POSITION_FILE = 'position.json';
const TOUR_FILE = 'tour.json';
const ANSWER_FILE = 'answer.json';
const QA_SUFFIX = '.qa.json';

type Focus = { file: string; line: number; endLine: number };

type StartTourOptions = {
  tour: Tour;
  exchanges: Exchange[];
  isReplay: boolean;
  force: boolean;
};

type QuestionLocation = {
  step: number | undefined;
  total: number | undefined;
  stepTitle: string | undefined;
  section: string | undefined;
};

type QuestionTourInfo = QuestionLocation & {
  tourId: string | undefined;
};

export type SaveProfileInput = {
  level: unknown;
  goals: unknown;
  focus: unknown;
  quiz: unknown;
};

export type PlayerOptions = {
  folders: string[];
  onChange: () => void;
  onLog?: (line: string) => void;
};

function historyScopeOf(value: unknown): HistoryScope {
  if (value === 'all') {
    return 'all';
  }
  return 'project';
}

function isValidHistoryPage(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function historyPageOf(value: unknown): number {
  if (isValidHistoryPage(value)) {
    return Math.floor(value);
  }
  return 0;
}

function themeOf(value: unknown): CliTheme | undefined {
  if (value === 'light' || value === 'dark') {
    return value;
  }
  return undefined;
}

function clampIndex(index: number, stepCount: number): number {
  const last = stepCount - 1;
  const bounded = Math.min(index, last);
  return Math.max(0, bounded);
}

function isValidStep(step: number, stepCount: number): boolean {
  if (!Number.isInteger(step)) {
    return false;
  }
  if (step < 0) {
    return false;
  }
  return step < stepCount;
}

function pageOf(id: unknown): number | undefined {
  let page: number;
  if (typeof id === 'number') {
    page = id;
  } else {
    page = Number(id);
  }
  if (!Number.isInteger(page) || page < 0) {
    return undefined;
  }
  return page;
}

function areSafeTourIds(sessionId: string, tourId: string): boolean {
  return isSafeId(sessionId) && isSafeId(tourId);
}

function isUnchanged(known: number | undefined, mtime: number): boolean {
  return known === undefined || known === mtime;
}

function isContinuingTour(tour: Tour, currentSessionId: string): boolean {
  if (tour.continues === true) {
    return true;
  }
  if (tour.continues === undefined) {
    return tour.sessionId === currentSessionId;
  }
  return false;
}

function writeQuestion(sessionId: string, question: Question): Promise<void> {
  const file = sessionFile(sessionId, QUESTION_FILE);
  return writeJson(file, question);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class Player {
  private tour: Tour | undefined;
  private index = 0;
  private isReplay = false;
  private sessionId: string | undefined;
  private readonly queue: Tour[] = [];
  private readonly endedTours = new Set<string>();
  private current: CurrentStep | undefined;
  private focus: Focus | undefined;
  private readonly exchanges = new TourExchanges(() => this.changed());
  private readonly history: HistoryStore;
  private readonly profiles = new ProfileStore();
  private readonly learning: LearningStore;
  private readonly quiz: QuizSession;
  private historyScope: HistoryScope = 'project';
  private historyPage = 0;
  private questionsPage = 0;
  private questionsTourId: string | undefined;
  private onboardingDismissed = false;
  private isEditingProfile = false;
  private plugin: PluginStatus = 'enabled';
  private savedTheme: CliTheme | undefined;
  private readonly startedAt = Date.now();
  private readonly seen = new Map<string, number>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private isPolling = false;
  private refreshing = false;
  private refreshRunning = false;
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly stepMtimes = new Map<string, number>();
  private readonly pendingEdits = new Map<string, string>();
  private readonly log: (line: string) => void;

  constructor(private readonly options: PlayerOptions) {
    this.history = new HistoryStore(options.folders);
    this.learning = new LearningStore(LEARNING_FILE, () => {
      if (!this.quiz?.isActive) {
        this.changed();
      }
    });
    this.quiz = new QuizSession({
      learning: this.learning,
      writeQuestion,
      onChange: () => this.changed(),
      exchanges: () => this.exchanges.all,
      graderSession: () => this.tour?.sessionId ?? this.sessionId,
    });
    this.log = options.onLog ?? (() => undefined);
  }

  async start(): Promise<void> {
    const state = await readCliState();
    this.onboardingDismissed = state.onboardingDismissed === true;
    this.historyScope = historyScopeOf(state.historyScope);
    this.historyPage = historyPageOf(state.historyPage);
    this.savedTheme = themeOf(state.theme);
    await this.profiles.load();
    await this.history.refresh();
    this.timer = setInterval(() => void this.poll(), POLL_MS);
    void this.poll();
  }

  dispose(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
    }
    this.quiz.dispose();
    this.learning.dispose();
    this.exchanges.dispose();
  }

  setPlugin(status: PluginStatus): void {
    if (status !== this.plugin) {
      this.plugin = status;
      this.changed();
    }
  }

  private syncQuestionsTour(): void {
    if (this.tour?.id !== this.questionsTourId) {
      this.questionsTourId = this.tour?.id;
      this.questionsPage = 0;
    }
  }

  private askContext(): string {
    const focus = this.focus;
    if (focus) {
      const label = lineLabel(focus.line, focus.endLine);
      return `Asking about ${basename(focus.file)}, ${label}`;
    }
    return 'Start a tour or open a file to ask about code';
  }

  private currentPayload(): CurrentStep | undefined {
    const current = this.current;
    if (!current) {
      return undefined;
    }
    const profile = this.profiles.profile;
    const quiz = quizSettingsOf(profile);
    let quickCheck: ReturnType<QuizSession['quickCheck']>;
    if (quiz.enabled) {
      quickCheck = this.quiz.quickCheck(this.index);
    }
    return { ...current, quickCheck };
  }

  private checksForCurrentTour(): GuidePayload['checks'] {
    const tour = this.tour;
    if (!tour) {
      return undefined;
    }
    const checks = this.learning.checksForTour(tour.sessionId, tour.id);
    const entries = [...checks].map(([step, state]) => [String(step), state] as const);
    return Object.fromEntries(entries);
  }

  async state(): Promise<GuidePayload> {
    await this.profiles.load();
    this.pruneQueue();
    this.syncQuestionsTour();
    const profile = this.profiles.profile;
    const quiz = quizSettingsOf(profile);
    let recall: GuidePayload['recall'];
    if (quiz.enabled) {
      recall = this.quiz.state(profile?.focus);
    }
    const current = this.currentPayload();
    const askContext = this.askContext();
    const checks = this.checksForCurrentTour();
    return {
      tour: this.tour,
      index: this.index,
      current,
      isReplay: this.isReplay,
      exchanges: this.exchanges.all,
      questionsPage: this.questionsPage,
      canAsk: this.canAsk(),
      askContext,
      profile,
      onboardingDismissed: this.onboardingDismissed,
      isEditingProfile: this.isEditingProfile,
      history: this.history.sessions,
      historyScope: this.historyScope,
      historyPage: this.historyPage,
      plugin: this.plugin,
      queued: this.queue.map((queued) => ({ id: queued.id, sessionId: queued.sessionId, title: queued.title })),
      recall,
      checks,
      points: this.learning.points(),
      refreshing: this.refreshing,
    };
  }

  async goTo(index: number): Promise<void> {
    const tour = this.tour;
    if (!tour) {
      return;
    }
    this.quiz.hide();
    this.index = clampIndex(index, tour.steps.length);
    const step = tour.steps[this.index];
    const resolved = await resolveStep(step);
    if (!step.source) {
      step.source = resolved.code;
    }
    const sections = sectionsOf(tour);
    const section = sectionAt(sections, this.index);
    const current: CurrentStep = {
      title: stepTitle(step),
      where: whereLabel(resolved.file, resolved.line, resolved.endLine),
      what: step.what,
      explain: step.explain,
      complexity: step.complexity,
      note: step.note,
      why: step.why,
      take: step.take,
      learn: step.learn,
      watch: step.watch,
      code: resolved.code,
      diff: step.diff,
      remember: step.remember,
      check: this.learning.stepCheck(tour.sessionId, tour.id, this.index),
      language: resolved.language,
    };
    this.current = current;
    this.focus = { file: resolved.file, line: resolved.line, endLine: resolved.endLine };
    const title = stepTitle(step);
    this.log(`Step ${this.index + 1}/${tour.steps.length} · ${title} · ${resolved.file}:${resolved.line + 1}`);
    const position: Position = {
      tourId: tour.id,
      step: this.index + 1,
      total: tour.steps.length,
      file: resolved.file,
      line: resolved.line + 1,
      endLine: resolved.endLine + 1,
      code: current.code,
      title: step.title,
      section: section?.title,
      updatedAt: Date.now(),
    };
    await this.writePosition(position);
    this.changed();
  }

  async next(): Promise<void> {
    const tour = this.tour;
    if (!tour) {
      return;
    }
    if (this.index >= tour.steps.length - 1) {
      const settings = quizSettingsOf(this.profiles.profile);
      const started = await this.quiz.startQuiz(settings);
      if (started) {
        return;
      }
      await this.end();
      return;
    }
    await this.goTo(this.index + 1);
  }

  async closeRecall(): Promise<void> {
    this.quiz.close();
  }

  async skipQuiz(): Promise<void> {
    await this.quiz.skip();
  }

  async showQuizResult(): Promise<void> {
    this.quiz.showResult();
  }

  private applyCurrentCheck(step: number, state: StepCheckState): void {
    if (this.current && this.index === step) {
      this.current.check = state;
    }
  }

  async checkStep(step: number, state: unknown): Promise<void> {
    if (!isStepCheckState(state)) {
      return;
    }
    const tour = this.tour;
    if (!tour) {
      return;
    }
    if (!isValidStep(step, tour.steps.length)) {
      return;
    }
    await this.learning.setStepCheck(tour.sessionId, tour.id, step, state);
    this.applyCurrentCheck(step, state);
    this.changed();
  }

  async recordActivity(id: string, answer: string, rating: unknown): Promise<void> {
    await this.quiz.rate(id, answer, rating);
  }

  async checkActivity(id: string, answer: string): Promise<void> {
    await this.quiz.check(id, answer);
  }

  private coachAnchor(): CoachAnchor | undefined {
    const focus = this.focus;
    if (!focus) {
      return undefined;
    }
    const tour = this.tour;
    let stepNumber: number | undefined;
    let total: number | undefined;
    let stepTitleValue: string | undefined;
    let sectionTitle: string | undefined;
    if (tour) {
      stepNumber = this.index + 1;
      total = tour.steps.length;
      const step = tour.steps[this.index];
      stepTitleValue = step?.title;
      const sections = sectionsOf(tour);
      const section = sectionAt(sections, this.index);
      sectionTitle = section?.title;
    }
    return {
      file: focus.file,
      line: focus.line + 1,
      endLine: focus.endLine + 1,
      step: stepNumber,
      total,
      stepTitle: stepTitleValue,
      section: sectionTitle,
    };
  }

  async requestRecallFeedback(items: unknown): Promise<void> {
    const anchor = this.coachAnchor();
    await this.quiz.requestCoach(items, anchor);
  }

  async prev(): Promise<void> {
    if (this.tour) {
      await this.goTo(this.index - 1);
    }
  }

  private async shouldLeaveQuiz(): Promise<boolean> {
    if (!this.quiz.isActive) {
      return false;
    }
    return this.quiz.confirmLeave();
  }

  private resetTourState(): void {
    this.exchanges.clearTimers();
    this.tour = undefined;
    this.current = undefined;
    this.focus = undefined;
    this.isReplay = false;
    this.stepMtimes.clear();
    this.pendingEdits.clear();
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = undefined;
    }
    this.refreshing = false;
    this.quiz.reset();
  }

  private async finishEndedTour(tour: Tour | undefined): Promise<void> {
    if (!tour) {
      return;
    }
    await this.writePosition({ tourId: tour.id, ended: true, updatedAt: Date.now() });
    this.log(`Tour ended · ${tour.title}`);
  }

  async end(): Promise<void> {
    const tour = this.tour;
    if (await this.shouldLeaveQuiz()) {
      return;
    }
    if (tour) {
      this.endedTours.add(tour.id);
    }
    const settings = quizSettingsOf(this.profiles.profile);
    await this.quiz.seedOnEnd(settings, this.quiz.isActive);
    this.resetTourState();
    await this.finishEndedTour(tour);
    const next = takeFreshTour(this.queue);
    if (next) {
      await this.startTour({ tour: next, exchanges: [], isReplay: false, force: true });
    }
    this.changed();
  }

  private askSessionId(): string | undefined {
    const tour = this.tour;
    if (tour) {
      return tour.sessionId;
    }
    return this.sessionId;
  }

  private questionLocation(tour: Tour): QuestionLocation {
    const steps = tour.steps;
    const step = steps[this.index];
    const sections = sectionsOf(tour);
    const section = sectionAt(sections, this.index);
    return {
      step: this.index + 1,
      total: steps.length,
      stepTitle: step?.title,
      section: section?.title,
    };
  }

  private questionTourInfo(): QuestionTourInfo {
    const tour = this.tour;
    if (!tour) {
      return { tourId: undefined, step: undefined, total: undefined, stepTitle: undefined, section: undefined };
    }
    const location = this.questionLocation(tour);
    return { tourId: tour.id, ...location };
  }

  private questionFor(question: string, focus: Focus): Question {
    const info = this.questionTourInfo();
    const code = this.current?.code;
    return {
      id: `question-${Date.now()}`,
      tourId: info.tourId,
      question,
      file: focus.file,
      line: focus.line + 1,
      endLine: focus.endLine + 1,
      step: info.step,
      total: info.total,
      code,
      stepTitle: info.stepTitle,
      section: info.section,
      askedAt: Date.now(),
    };
  }

  private recordAskedExchange(asked: Question): void {
    let stepNumber: number | undefined;
    if (this.tour) {
      stepNumber = this.index;
    }
    this.exchanges.add({
      id: asked.id,
      question: asked.question,
      file: asked.file,
      line: asked.line,
      endLine: asked.endLine,
      step: stepNumber,
      isPending: true,
      isStale: false,
    });
  }

  async ask(text: string): Promise<void> {
    const sessionId = this.askSessionId();
    if (!sessionId) {
      this.log('No Claude Code session to ask yet. Start a tour with /braniac:tour first.');
      return;
    }
    const focus = this.focus;
    if (!focus) {
      this.log('Start a tour to ask about the code.');
      return;
    }
    const question = text.trim();
    if (!question) {
      return;
    }
    const asked = this.questionFor(question, focus);
    const questionFile = sessionFile(sessionId, QUESTION_FILE);
    await writeJson(questionFile, asked);
    this.recordAskedExchange(asked);
    void this.saveExchanges();
    this.log('Question sent to Claude');
    this.changed();
  }

  async replay(sessionId: string, tourId: string): Promise<void> {
    await this.history.refresh();
    const found = await this.history.open(sessionId, tourId);
    if (!found) {
      this.log('Could not find that tour any more.');
      this.changed();
      return;
    }
    const exchanges = found.exchanges.map((saved): Exchange => ({
      id: saved.id,
      question: saved.question,
      answer: saved.answer,
      file: saved.file,
      line: saved.line,
      endLine: saved.endLine,
      glossary: saved.glossary,
      isPending: false,
      isStale: saved.answer === undefined,
    }));
    await this.startTour({ tour: found.tour, exchanges, isReplay: true, force: true });
  }

  async reveal(): Promise<void> {
    const focus = this.focus;
    if (!focus) {
      return;
    }
    this.revealPath(focus.file, focus.line + 1, focus.endLine + 1);
  }

  async revealExchange(id: string): Promise<void> {
    const exchanges = this.exchanges.all;
    const exchange = exchanges.find((candidate) => candidate.id === id);
    if (exchange?.file && exchange.line !== undefined) {
      this.revealPath(exchange.file, exchange.line, exchange.endLine);
    }
  }

  async revealStep(step: number): Promise<void> {
    const tour = this.tour;
    if (!tour) {
      return;
    }
    if (!isValidStep(step, tour.steps.length)) {
      return;
    }
    const resolved = await resolveStep(tour.steps[step]);
    this.revealPath(resolved.file, resolved.line + 1, resolved.endLine + 1);
  }

  async refreshHistory(): Promise<void> {
    await this.history.refresh();
    this.changed();
  }

  async setTheme(theme: CliTheme): Promise<void> {
    this.savedTheme = theme;
    await this.persistCliState();
    this.changed();
  }

  async setHistoryScope(id: unknown): Promise<void> {
    if (id !== 'project' && id !== 'all') {
      return;
    }
    this.historyScope = id;
    this.historyPage = 0;
    await this.persistCliState();
    this.changed();
  }

  async setHistoryPage(id: unknown): Promise<void> {
    const page = pageOf(id);
    if (page === undefined) {
      return;
    }
    this.historyPage = page;
    await this.persistCliState();
    this.changed();
  }

  async setQuestionsPage(id: unknown): Promise<void> {
    const page = pageOf(id);
    if (page === undefined) {
      return;
    }
    this.questionsPage = page;
    this.changed();
  }

  async saveProfile(input: SaveProfileInput): Promise<void> {
    const saved = await this.profiles.save(input).catch(() => undefined);
    if (!saved) {
      this.log('Could not save your topics of interest to ~/.braniac/profile.json.');
      return;
    }
    this.isEditingProfile = false;
    this.log('Topics of interest saved');
    this.changed();
  }

  async skipOnboarding(): Promise<void> {
    this.onboardingDismissed = true;
    await this.persistCliState();
    this.changed();
  }

  editProfile(): void {
    this.isEditingProfile = true;
    this.changed();
  }

  cancelProfile(): void {
    this.isEditingProfile = false;
    this.changed();
  }

  installPlugin(): void {
    this.log(
      'Install the Claude Code plugin: claude plugin marketplace add oliverkuchies/braniac, then claude plugin install braniac@braniac --scope user.',
    );
  }

  private canAsk(): boolean {
    return (
      this.tour !== undefined && this.focus !== undefined && this.sessionId !== undefined && this.plugin !== 'disabled'
    );
  }

  private shouldIgnoreTour(tour: Tour, force: boolean): boolean {
    if (tour.steps.length === 0) {
      return true;
    }
    if (!force && this.endedTours.has(tour.id)) {
      return true;
    }
    return false;
  }

  private isCurrentOrQueued(tour: Tour, current: Tour): boolean {
    if (tour.id === current.id) {
      return true;
    }
    return this.queue.some((queued) => queued.id === tour.id);
  }

  private queueTour(tour: Tour): void {
    const fresh = freshTours(this.queue);
    const kept = fresh.filter((queued) => !this.supersedes(queued, tour));
    this.queue.splice(0, this.queue.length, ...kept, tour);
    this.queue.sort((a, b) => a.createdAt - b.createdAt);
    this.exchanges.remember(tour.sessionId, tour.id);
    this.changed();
  }

  private handleExistingTour(tour: Tour, force: boolean): boolean {
    const current = this.tour;
    if (force) {
      return false;
    }
    if (!current) {
      return false;
    }
    if (this.isCurrentOrQueued(tour, current)) {
      return true;
    }
    if (isContinuingTour(tour, current.sessionId)) {
      return false;
    }
    this.queueTour(tour);
    return true;
  }

  private async endPreviousTourSession(previous: Tour, tour: Tour): Promise<void> {
    if (previous.sessionId === tour.sessionId) {
      return;
    }
    const file = sessionFile(previous.sessionId, POSITION_FILE);
    const payload = {
      tourId: previous.id,
      ended: true,
      updatedAt: Date.now(),
    };
    await writeJson(file, payload).catch(() => undefined);
  }

  private async activateTour(tour: Tour, exchanges: Exchange[], isReplay: boolean): Promise<void> {
    this.tour = tour;
    this.sessionId = tour.sessionId;
    this.isReplay = isReplay;
    this.index = 0;
    this.quiz.reset(tour);
    this.exchanges.select(tour.sessionId, tour.id);
    this.exchanges.replace(exchanges);
    this.refreshing = false;
    this.pendingEdits.clear();
    await this.rememberStepMtimes(tour);
    await this.goTo(0);
  }

  private async startTour(options: StartTourOptions): Promise<void> {
    const { tour, exchanges, isReplay, force } = options;
    if (this.shouldIgnoreTour(tour, force)) {
      return;
    }
    if (force) {
      this.endedTours.delete(tour.id);
    }
    if (this.handleExistingTour(tour, force)) {
      return;
    }
    const previous = this.tour;
    if (previous) {
      await this.endPreviousTourSession(previous, tour);
    }
    await this.activateTour(tour, exchanges, isReplay);
  }

  private supersedes(queued: Tour, tour: Tour): boolean {
    return tour.continues !== false && queued.sessionId === tour.sessionId;
  }

  private pruneQueue(): void {
    const fresh = freshTours(this.queue);
    this.queue.splice(0, this.queue.length, ...fresh);
  }

  private async handleActiveAnswer(sessionId: string, answer: Answer): Promise<void> {
    this.exchanges.answer(answer, { file: this.focus?.file });
    this.sessionId = sessionId;
    void this.saveExchanges();
    this.log('Claude answered');
  }

  private async handleBackgroundAnswer(sessionId: string, answer: Answer): Promise<void> {
    const attached = this.exchanges.answer(answer, { file: this.focus?.file }, sessionId);
    await this.saveExchangesFor(attached.sessionId, attached.tourId);
  }

  private async showAnswer(sessionId: string, answer: Answer): Promise<void> {
    if (await this.quiz.onAnswer(sessionId, answer)) {
      return;
    }
    const active = this.tour?.sessionId === sessionId;
    if (active) {
      await this.handleActiveAnswer(sessionId, answer);
    } else {
      await this.handleBackgroundAnswer(sessionId, answer);
    }
    this.changed();
  }

  private refreshHistorySoon(): void {
    void this.history.refresh().then(() => this.changed());
  }

  private isTourSavable(tour: Tour): boolean {
    if (!isSafeId(tour.id)) {
      return false;
    }
    if (!isSafeId(tour.sessionId)) {
      return false;
    }
    const all = this.exchanges.all;
    return all.length > 0;
  }

  private async saveExchanges(): Promise<void> {
    const tour = this.tour;
    if (!tour) {
      return;
    }
    if (!this.isTourSavable(tour)) {
      return;
    }
    const saved = this.exchanges.saved();
    const file = historyFile(tour.sessionId, `${tour.id}${QA_SUFFIX}`);
    try {
      await writeJson(file, saved);
      this.refreshHistorySoon();
    } catch {
      return;
    }
  }

  private async saveExchangesFor(sessionId: string, tourId: string): Promise<void> {
    if (!areSafeTourIds(sessionId, tourId)) {
      return;
    }
    const saved = this.exchanges.savedFor(sessionId, tourId);
    if (saved.length === 0) {
      return;
    }
    const file = historyFile(sessionId, `${tourId}${QA_SUFFIX}`);
    try {
      await writeJson(file, saved);
      this.refreshHistorySoon();
    } catch {
      return;
    }
  }

  private positionSessionId(): string | undefined {
    const tour = this.tour;
    if (tour) {
      return tour.sessionId;
    }
    return this.sessionId;
  }

  private async writePosition(position: Position): Promise<void> {
    const sessionId = this.positionSessionId();
    if (!sessionId) {
      return;
    }
    if (!isSafeId(sessionId)) {
      return;
    }
    const file = sessionFile(sessionId, POSITION_FILE);
    try {
      await writeJson(file, position);
    } catch {
      return;
    }
  }

  private cliStateSnapshot(): CliState {
    const state: CliState = {
      onboardingDismissed: this.onboardingDismissed,
      historyScope: this.historyScope,
      historyPage: this.historyPage,
    };
    if (this.savedTheme) {
      state.theme = this.savedTheme;
    }
    return state;
  }

  private async persistCliState(): Promise<void> {
    const state = this.cliStateSnapshot();
    try {
      await writeCliState(state);
    } catch {
      return;
    }
  }

  private revealRange(line: number, endLine: number | undefined): string {
    if (endLine !== undefined && endLine > line) {
      return `:${line}-${endLine}`;
    }
    return `:${line}`;
  }

  private revealPath(file: string, line: number, endLine: number | undefined): void {
    const range = this.revealRange(line, endLine);
    this.log(`${file}${range}`);
  }

  private isForThisWindow(tour: Tour): boolean {
    const folders = this.options.folders;
    if (folders.length === 0) {
      return true;
    }
    return tour.steps.some((step) => typeof step?.file === 'string' && isInWorkspace(step.file, folders));
  }

  private async readSessionIds(): Promise<string[] | undefined> {
    try {
      return await fs.readdir(SESSIONS_ROOT);
    } catch {
      return undefined;
    }
  }

  private async pollProfiles(): Promise<void> {
    const loaded = await this.profiles.load();
    if (loaded) {
      this.changed();
    }
  }

  private isEligibleTour(tour: Tour): boolean {
    if (!Array.isArray(tour.steps)) {
      return false;
    }
    if (tour.steps.length === 0) {
      return false;
    }
    if (!isFreshTour(tour)) {
      return false;
    }
    return this.isForThisWindow(tour);
  }

  private shouldStartTour(tour: Tour): boolean {
    return this.isEligibleTour(tour) && tour.id !== this.tour?.id;
  }

  private async handleTourFile(sessionId: string, tour: Tour): Promise<void> {
    await this.history.refresh();
    if (!this.shouldStartTour(tour) || this.endedTours.has(tour.id)) {
      this.changed();
      return;
    }
    const next = { ...tour, sessionId };
    await this.startTour({ tour: next, exchanges: [], isReplay: false, force: false });
  }

  private async checkTourFile(sessionId: string): Promise<void> {
    const file = sessionFile(sessionId, TOUR_FILE);
    await this.check<Tour>(file, async (tour) => {
      await this.handleTourFile(sessionId, tour);
    });
  }

  private async handleAnswerFile(sessionId: string, answer: Answer): Promise<void> {
    if (typeof answer.text === 'string' && answer.at >= this.startedAt) {
      await this.showAnswer(sessionId, answer);
    }
  }

  private async checkAnswerFile(sessionId: string): Promise<void> {
    const file = sessionFile(sessionId, ANSWER_FILE);
    await this.check<Answer>(file, async (answer) => {
      await this.handleAnswerFile(sessionId, answer);
    });
  }

  private async pollSession(sessionId: string): Promise<void> {
    await this.checkTourFile(sessionId);
    await this.checkAnswerFile(sessionId);
  }

  private async pollCycle(): Promise<void> {
    await this.pollProfiles();
    const sessions = await this.readSessionIds();
    if (!sessions) {
      return;
    }
    for (const sessionId of sessions) {
      if (isSafeId(sessionId)) {
        await this.pollSession(sessionId);
      }
    }
    await this.checkStepFiles();
  }

  private async poll(): Promise<void> {
    if (this.isPolling) {
      return;
    }
    this.isPolling = true;
    try {
      await this.pollCycle();
    } finally {
      this.isPolling = false;
    }
  }

  private async fileMtime(file: string): Promise<number | undefined> {
    try {
      const stats = await fs.stat(file);
      return stats.mtimeMs;
    } catch {
      return undefined;
    }
  }

  private async fileText(file: string): Promise<string | undefined> {
    try {
      return await fs.readFile(file, 'utf8');
    } catch {
      return undefined;
    }
  }

  private async rememberStepMtimes(tour: Tour): Promise<void> {
    this.stepMtimes.clear();
    for (const step of tour.steps) {
      const mtime = await this.fileMtime(step.file);
      if (mtime !== undefined) {
        this.stepMtimes.set(step.file, mtime);
      }
    }
  }

  private async checkStepFile(file: string): Promise<void> {
    const mtime = await this.fileMtime(file);
    if (mtime === undefined) {
      return;
    }
    const known = this.stepMtimes.get(file);
    this.stepMtimes.set(file, mtime);
    if (isUnchanged(known, mtime)) {
      return;
    }
    const text = await this.fileText(file);
    if (text === undefined) {
      return;
    }
    this.pendingEdits.set(file, text);
    this.markRefreshing();
    this.scheduleRefresh();
  }

  private markRefreshing(): void {
    if (!this.refreshing) {
      this.refreshing = true;
      this.changed();
    }
  }

  private async checkStepFiles(): Promise<void> {
    const tour = this.tour;
    if (!tour || this.isReplay || this.quiz.isActive) {
      return;
    }
    const mapped = tour.steps.map((step) => step.file);
    for (const file of new Set(mapped)) {
      await this.checkStepFile(file);
    }
  }

  private scheduleRefresh(): void {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
    }
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined;
      void this.flushRefresh();
    }, REFRESH_DEBOUNCE_MS);
  }

  private async drainPendingEdits(): Promise<void> {
    while (this.pendingEdits.size > 0) {
      const entries = this.pendingEdits.entries();
      const batch = [...entries];
      this.pendingEdits.clear();
      for (const [file, text] of batch) {
        await this.refreshFromFile(file, text);
      }
    }
  }

  private hasPendingEdits(): boolean {
    return this.pendingEdits.size > 0;
  }

  private async finishRefresh(startedAt: number): Promise<void> {
    if (this.hasPendingEdits()) {
      this.scheduleRefresh();
      return;
    }
    const wait = REFRESH_MIN_MS - (Date.now() - startedAt);
    if (wait > 0) {
      await delay(wait);
    }
    if (this.hasPendingEdits()) {
      this.scheduleRefresh();
      return;
    }
    if (this.refreshing) {
      this.refreshing = false;
      this.changed();
    }
  }

  private async flushRefresh(): Promise<void> {
    if (this.refreshRunning) {
      return;
    }
    this.refreshRunning = true;
    const startedAt = Date.now();
    try {
      await this.drainPendingEdits();
    } finally {
      this.refreshRunning = false;
    }
    await this.finishRefresh(startedAt);
  }

  private async refreshCurrentStep(tour: Tour, file: string): Promise<void> {
    const current = tour.steps[this.index];
    if (current && sameFile(current.file, file)) {
      await this.goTo(this.index);
      return;
    }
    this.changed();
  }

  private async refreshFromFile(file: string, text: string): Promise<void> {
    const tour = this.tour;
    if (!tour || this.isReplay) {
      return;
    }
    const { steps, changed } = refreshTourSteps(tour.steps, file, text);
    if (!changed) {
      return;
    }
    const updated = { ...tour, steps };
    this.tour = updated;
    await this.persistTour(updated);
    await this.refreshCurrentStep(updated, file);
  }

  private async persistTour(tour: Tour): Promise<void> {
    if (!isSafeId(tour.sessionId) || !isSafeId(tour.id)) {
      return;
    }
    const sessionTour = sessionFile(tour.sessionId, TOUR_FILE);
    await writeJson(sessionTour, tour).catch(() => undefined);
    const historyTour = historyFile(tour.sessionId, `${tour.id}.json`);
    await writeJson(historyTour, tour).catch(() => undefined);
  }

  private async check<T>(file: string, handle: (value: T) => void | Promise<void>): Promise<void> {
    let mtime: number;
    try {
      const stats = await fs.stat(file);
      mtime = stats.mtimeMs;
    } catch {
      return;
    }
    if (this.seen.get(file) === mtime) {
      return;
    }
    const value = await readJson<T>(file);
    if (value === undefined) {
      return;
    }
    this.seen.set(file, mtime);
    await handle(value);
  }

  private changed(): void {
    this.options.onChange();
  }
}
