import * as fs from 'fs/promises';
import { isSafeId, readJson, writeJson } from './bridge';
import { readCliState, writeCliState } from './cliState';
import { resolveStep, whereLabel } from './files';
import { HistoryStore, isInWorkspace } from './history';
import { historyFile, LEARNING_FILE, SESSIONS_ROOT, sessionFile } from './paths';
import { ProfileStore } from './profileStore';
import type { GuidePayload } from '../shared/host';
import { LearningStore } from '../shared/learningStore';
import { isStepCheckState } from '../shared/recall';
import { QuizSession } from '../shared/quizSession';
import { quizSettingsOf } from '../shared/topics';
import type { CliTheme } from '../shared/cli/theme';
import type { HistoryScope } from '../shared/guideHtml';
import { basename, lineLabel, stepTitle } from '../shared/labels';
import { sectionAt, sectionsOf } from '../shared/model';
import type { CurrentStep, Exchange } from '../shared/model';
import type { Answer, PluginStatus, Position, Question, SavedExchange, Tour } from '../shared/protocol';
import { TourExchanges } from '../shared/tourExchanges';
import { freshTours, isFreshTour, takeFreshTour } from '../shared/tourQueue';
import { refreshTourSteps, sameFile } from '../shared/tourRefresh';

const POLL_MS = 750;
const REFRESH_DEBOUNCE_MS = 450;
const REFRESH_MIN_MS = 650;

type Focus = { file: string; line: number; endLine: number };

export type PlayerOptions = {
  folders: string[];
  onChange: () => void;
  onLog?: (line: string) => void;
};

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
      writeQuestion: (sessionId, question) => writeJson(sessionFile(sessionId, 'question.json'), question),
      onChange: () => this.changed(),
      exchanges: () => this.exchanges.all,
      graderSession: () => this.tour?.sessionId ?? this.sessionId,
    });
    this.log = options.onLog ?? (() => undefined);
  }

  async start(): Promise<void> {
    const state = await readCliState();
    this.onboardingDismissed = state.onboardingDismissed === true;
    this.historyScope = state.historyScope === 'all' ? 'all' : 'project';
    this.historyPage =
      typeof state.historyPage === 'number' && Number.isFinite(state.historyPage) && state.historyPage > 0
        ? Math.floor(state.historyPage)
        : 0;
    this.savedTheme = state.theme === 'light' || state.theme === 'dark' ? state.theme : undefined;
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

  async state(): Promise<GuidePayload> {
    await this.profiles.load();
    this.pruneQueue();
    if (this.tour?.id !== this.questionsTourId) {
      this.questionsTourId = this.tour?.id;
      this.questionsPage = 0;
    }
    const quiz = quizSettingsOf(this.profiles.profile);
    const recall = quiz.enabled ? this.quiz.state(this.profiles.profile?.focus) : undefined;
    return {
      tour: this.tour,
      index: this.index,
      current: this.current && {
        ...this.current,
        quickCheck: quiz.enabled ? this.quiz.quickCheck(this.index) : undefined,
      },
      isReplay: this.isReplay,
      exchanges: this.exchanges.all,
      questionsPage: this.questionsPage,
      canAsk: this.canAsk(),
      askContext: this.focus
        ? `Asking about ${basename(this.focus.file)}, ${lineLabel(this.focus.line, this.focus.endLine)}`
        : 'Start a tour or open a file to ask about code',
      profile: this.profiles.profile,
      onboardingDismissed: this.onboardingDismissed,
      isEditingProfile: this.isEditingProfile,
      history: this.history.sessions,
      historyScope: this.historyScope,
      historyPage: this.historyPage,
      plugin: this.plugin,
      queued: this.queue.map((queued) => ({ id: queued.id, sessionId: queued.sessionId, title: queued.title })),
      recall,
      checks: this.tour
        ? Object.fromEntries(
            [...this.learning.checksForTour(this.tour.sessionId, this.tour.id)].map(([step, state]) => [
              String(step),
              state,
            ]),
          )
        : undefined,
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
    this.index = Math.max(0, Math.min(index, tour.steps.length - 1));
    const step = tour.steps[this.index];
    const resolved = await resolveStep(step);
    if (!step.source) {
      step.source = resolved.code;
    }
    const section = sectionAt(sectionsOf(tour), this.index);
    this.current = {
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
    this.focus = { file: resolved.file, line: resolved.line, endLine: resolved.endLine };
    this.log(
      `Step ${this.index + 1}/${tour.steps.length} · ${stepTitle(step)} · ${resolved.file}:${resolved.line + 1}`,
    );
    await this.writePosition({
      tourId: tour.id,
      step: this.index + 1,
      total: tour.steps.length,
      file: resolved.file,
      line: resolved.line + 1,
      endLine: resolved.endLine + 1,
      code: this.current.code,
      title: step.title,
      section: section?.title,
      updatedAt: Date.now(),
    });
    this.changed();
  }

  async next(): Promise<void> {
    if (!this.tour) {
      return;
    }
    if (this.index >= this.tour.steps.length - 1) {
      if (await this.quiz.startQuiz(quizSettingsOf(this.profiles.profile))) {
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

  async checkStep(step: number, state: unknown): Promise<void> {
    if (!isStepCheckState(state)) {
      return;
    }
    const tour = this.tour;
    if (!tour || !Number.isInteger(step) || step < 0 || step >= tour.steps.length) {
      return;
    }
    await this.learning.setStepCheck(tour.sessionId, tour.id, step, state);
    if (this.current && this.index === step) {
      this.current.check = state;
    }
    this.changed();
  }

  async recordActivity(id: string, answer: string, rating: unknown): Promise<void> {
    await this.quiz.rate(id, answer, rating);
  }

  async checkActivity(id: string, answer: string): Promise<void> {
    await this.quiz.check(id, answer);
  }

  async requestRecallFeedback(items: unknown): Promise<void> {
    const focus = this.focus;
    const tour = this.tour;
    const step = tour?.steps[this.index];
    await this.quiz.requestCoach(
      items,
      focus
        ? {
            file: focus.file,
            line: focus.line + 1,
            endLine: focus.endLine + 1,
            step: tour ? this.index + 1 : undefined,
            total: tour?.steps.length,
            stepTitle: step?.title,
            section: tour ? sectionAt(sectionsOf(tour), this.index)?.title : undefined,
          }
        : undefined,
    );
  }

  async prev(): Promise<void> {
    if (this.tour) {
      await this.goTo(this.index - 1);
    }
  }

  async end(): Promise<void> {
    const tour = this.tour;
    if (this.quiz.isActive && (await this.quiz.confirmLeave())) {
      return;
    }
    if (tour) {
      this.endedTours.add(tour.id);
    }
    await this.quiz.seedOnEnd(quizSettingsOf(this.profiles.profile), this.quiz.isActive);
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
    if (tour) {
      await this.writePosition({ tourId: tour.id, ended: true, updatedAt: Date.now() });
      this.log(`Tour ended · ${tour.title}`);
    }
    const next = takeFreshTour(this.queue);
    if (next) {
      await this.startTour(next, [], false, true);
    }
    this.changed();
  }

  async ask(text: string): Promise<void> {
    const sessionId = this.tour?.sessionId ?? this.sessionId;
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
    const step = this.tour?.steps[this.index];
    const section = this.tour ? sectionAt(sectionsOf(this.tour), this.index) : undefined;
    const asked: Question = {
      id: `question-${Date.now()}`,
      tourId: this.tour?.id,
      question,
      file: focus.file,
      line: focus.line + 1,
      endLine: focus.endLine + 1,
      step: this.tour ? this.index + 1 : undefined,
      total: this.tour?.steps.length,
      code: this.current?.code,
      stepTitle: step?.title,
      section: section?.title,
      askedAt: Date.now(),
    };
    await writeJson(sessionFile(sessionId, 'question.json'), asked);

    this.exchanges.add({
      id: asked.id,
      question,
      file: asked.file,
      line: asked.line,
      endLine: asked.endLine,
      step: this.tour ? this.index : undefined,
      isPending: true,
      isStale: false,
    });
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
    const exchanges = found.exchanges.map(
      (saved): Exchange => ({
        id: saved.id,
        question: saved.question,
        answer: saved.answer,
        file: saved.file,
        line: saved.line,
        endLine: saved.endLine,
        glossary: saved.glossary,
        isPending: false,
        isStale: saved.answer === undefined,
      }),
    );
    await this.startTour(found.tour, exchanges, true, true);
  }

  async reveal(): Promise<void> {
    if (!this.focus) {
      return;
    }
    this.revealPath(this.focus.file, this.focus.line + 1, this.focus.endLine + 1);
  }

  async revealExchange(id: string): Promise<void> {
    const exchange = this.exchanges.all.find((candidate) => candidate.id === id);
    if (exchange?.file && exchange.line !== undefined) {
      this.revealPath(exchange.file, exchange.line, exchange.endLine);
    }
  }

  async revealStep(step: number): Promise<void> {
    const tour = this.tour;
    if (!tour || !Number.isInteger(step) || step < 0 || step >= tour.steps.length) {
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
    const page = typeof id === 'number' ? id : Number(id);
    if (!Number.isInteger(page) || page < 0) {
      return;
    }
    this.historyPage = page;
    await this.persistCliState();
    this.changed();
  }

  async setQuestionsPage(id: unknown): Promise<void> {
    const page = typeof id === 'number' ? id : Number(id);
    if (!Number.isInteger(page) || page < 0) {
      return;
    }
    this.questionsPage = page;
    this.changed();
  }

  async saveProfile(level: unknown, goals: unknown, focus: unknown, quiz: unknown): Promise<void> {
    const saved = await this.profiles.save({ level, goals, focus, quiz }).catch(() => undefined);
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
    this.log('Install the Claude Code plugin: claude plugin marketplace add oliverkuchies/braniac, then claude plugin install braniac@braniac --scope user.');
  }

  private canAsk(): boolean {
    return this.tour !== undefined && this.focus !== undefined && this.sessionId !== undefined && this.plugin !== 'disabled';
  }

  private async startTour(
    tour: Tour,
    exchanges: Exchange[] = [],
    isReplay = false,
    force = false,
  ): Promise<void> {
    if (tour.steps.length === 0 || (!force && this.endedTours.has(tour.id))) {
      return;
    }
    if (force) {
      this.endedTours.delete(tour.id);
    }
    if (this.tour && !force) {
      if (tour.id === this.tour.id || this.queue.some((queued) => queued.id === tour.id)) {
        return;
      }
      const continues =
        tour.continues === true || (tour.continues === undefined && tour.sessionId === this.tour.sessionId);
      if (!continues) {
        this.queue.splice(
          0,
          this.queue.length,
          ...freshTours(this.queue).filter((queued) => !this.supersedes(queued, tour)),
          tour,
        );
        this.queue.sort((a, b) => a.createdAt - b.createdAt);
        this.exchanges.remember(tour.sessionId, tour.id);
        this.changed();
        return;
      }
    }
    const previous = this.tour;
    if (previous && previous.sessionId !== tour.sessionId) {
      await writeJson(sessionFile(previous.sessionId, 'position.json'), {
        tourId: previous.id,
        ended: true,
        updatedAt: Date.now(),
      }).catch(() => undefined);
    }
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

  private supersedes(queued: Tour, tour: Tour): boolean {
    return tour.continues !== false && queued.sessionId === tour.sessionId;
  }

  private pruneQueue(): void {
    this.queue.splice(0, this.queue.length, ...freshTours(this.queue));
  }

  private async showAnswer(sessionId: string, answer: Answer): Promise<void> {
    if (await this.quiz.onAnswer(sessionId, answer)) {
      return;
    }
    const active = this.tour?.sessionId === sessionId;
    const attached = active
      ? this.exchanges.answer(answer, { file: this.focus?.file })
      : this.exchanges.answer(answer, { file: this.focus?.file }, sessionId);
    if (active) {
      this.sessionId = sessionId;
      void this.saveExchanges();
      this.log('Claude answered');
    } else {
      await this.saveExchangesFor(attached.sessionId, attached.tourId);
    }
    this.changed();
  }

  private async saveExchanges(): Promise<void> {
    const tour = this.tour;
    if (!tour || !isSafeId(tour.id) || !isSafeId(tour.sessionId) || this.exchanges.all.length === 0) {
      return;
    }
    try {
      await writeJson(historyFile(tour.sessionId, `${tour.id}.qa.json`), this.exchanges.saved());
      void this.history.refresh().then(() => this.changed());
    } catch {
      return;
    }
  }

  private async saveExchangesFor(sessionId: string, tourId: string): Promise<void> {
    if (!isSafeId(sessionId) || !isSafeId(tourId)) {
      return;
    }
    const saved = this.exchanges.savedFor(sessionId, tourId);
    if (saved.length === 0) {
      return;
    }
    try {
      await writeJson(historyFile(sessionId, `${tourId}.qa.json`), saved);
      void this.history.refresh().then(() => this.changed());
    } catch {
      return;
    }
  }

  private async writePosition(position: Position): Promise<void> {
    const sessionId = this.tour?.sessionId ?? this.sessionId;
    if (!sessionId || !isSafeId(sessionId)) {
      return;
    }
    try {
      await writeJson(sessionFile(sessionId, 'position.json'), position);
    } catch {
      return;
    }
  }

  private async persistCliState(): Promise<void> {
    try {
      await writeCliState({
        onboardingDismissed: this.onboardingDismissed,
        historyScope: this.historyScope,
        historyPage: this.historyPage,
        ...(this.savedTheme ? { theme: this.savedTheme } : {}),
      });
    } catch {
      return;
    }
  }

  private revealPath(file: string, line: number, endLine: number | undefined): void {
    const range = endLine !== undefined && endLine > line ? `:${line}-${endLine}` : `:${line}`;
    this.log(`${file}${range}`);
  }

  private isForThisWindow(tour: Tour): boolean {
    if (this.options.folders.length === 0) {
      return true;
    }
    return tour.steps.some((step) => typeof step?.file === 'string' && isInWorkspace(step.file, this.options.folders));
  }

  private async poll(): Promise<void> {
    if (this.isPolling) {
      return;
    }
    this.isPolling = true;
    try {
      if (await this.profiles.load()) {
        this.changed();
      }
      let sessions: string[];
      try {
        sessions = await fs.readdir(SESSIONS_ROOT);
      } catch {
        return;
      }
      for (const sessionId of sessions) {
        if (!isSafeId(sessionId)) {
          continue;
        }
        await this.check<Tour>(sessionFile(sessionId, 'tour.json'), async (tour) => {
          void this.history.refresh().then(() => this.changed());
          if (
            Array.isArray(tour.steps) &&
            tour.steps.length > 0 &&
            isFreshTour(tour) &&
            this.isForThisWindow(tour) &&
            tour.id !== this.tour?.id
          ) {
            await this.startTour({ ...tour, sessionId });
          }
        });
        await this.check<Answer>(sessionFile(sessionId, 'answer.json'), async (answer) => {
          if (typeof answer.text === 'string' && answer.at >= this.startedAt) {
            await this.showAnswer(sessionId, answer);
          }
        });
      }
      await this.checkStepFiles();
    } finally {
      this.isPolling = false;
    }
  }

  private async rememberStepMtimes(tour: Tour): Promise<void> {
    this.stepMtimes.clear();
    for (const step of tour.steps) {
      try {
        this.stepMtimes.set(step.file, (await fs.stat(step.file)).mtimeMs);
      } catch {
        continue;
      }
    }
  }

  private async checkStepFiles(): Promise<void> {
    const tour = this.tour;
    if (!tour || this.isReplay || this.quiz.isActive) {
      return;
    }
    for (const file of new Set(tour.steps.map((step) => step.file))) {
      let mtime: number;
      try {
        mtime = (await fs.stat(file)).mtimeMs;
      } catch {
        continue;
      }
      const known = this.stepMtimes.get(file);
      this.stepMtimes.set(file, mtime);
      if (known === undefined || known === mtime) {
        continue;
      }
      try {
        this.pendingEdits.set(file, await fs.readFile(file, 'utf8'));
      } catch {
        continue;
      }
      if (!this.refreshing) {
        this.refreshing = true;
        this.changed();
      }
      this.scheduleRefresh();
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

  private async flushRefresh(): Promise<void> {
    if (this.refreshRunning) {
      return;
    }
    this.refreshRunning = true;
    const startedAt = Date.now();
    try {
      while (this.pendingEdits.size > 0) {
        const batch = [...this.pendingEdits.entries()];
        this.pendingEdits.clear();
        for (const [file, text] of batch) {
          await this.refreshFromFile(file, text);
        }
      }
    } finally {
      this.refreshRunning = false;
    }
    if (this.pendingEdits.size > 0) {
      this.scheduleRefresh();
      return;
    }
    const wait = REFRESH_MIN_MS - (Date.now() - startedAt);
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    if (this.pendingEdits.size > 0) {
      this.scheduleRefresh();
      return;
    }
    if (this.refreshing) {
      this.refreshing = false;
      this.changed();
    }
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
    const current = updated.steps[this.index];
    if (current && sameFile(current.file, file)) {
      await this.goTo(this.index);
    } else {
      this.changed();
    }
  }

  private async persistTour(tour: Tour): Promise<void> {
    if (!isSafeId(tour.sessionId) || !isSafeId(tour.id)) {
      return;
    }
    await writeJson(sessionFile(tour.sessionId, 'tour.json'), tour).catch(() => undefined);
    await writeJson(historyFile(tour.sessionId, `${tour.id}.json`), tour).catch(() => undefined);
  }

  private async check<T>(file: string, handle: (value: T) => void | Promise<void>): Promise<void> {
    let mtime: number;
    try {
      mtime = (await fs.stat(file)).mtimeMs;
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
