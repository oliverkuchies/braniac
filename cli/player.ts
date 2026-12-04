import * as fs from 'fs/promises';
import { isSafeId, readJson, writeJson } from './bridge';
import { readCliState, writeCliState } from './cliState';
import { resolveStep, whereLabel } from './files';
import { HistoryStore, isInWorkspace } from './history';
import { historyFile, LEARNING_FILE, SESSIONS_ROOT, sessionFile } from './paths';
import { ProfileStore } from './profileStore';
import type { GuidePayload } from '../shared/host';
import { LearningStore } from '../shared/learningStore';
import { activityViews, planQuiz } from '../shared/activities';
import {
  activityId,
  isRecallRating,
  isStepCheckState,
  recallFeedbackFrom,
  recallView,
  type RecallItem,
} from '../shared/recall';
import type { ActivityFeedback, RecallState } from '../shared/model';
import { quizSettingsOf } from '../shared/topics';
import type { CliTheme } from '../shared/cli/theme';
import type { HistoryScope } from '../shared/guideHtml';
import { basename, lineLabel, stepTitle } from '../shared/labels';
import { sectionAt, sectionsOf } from '../shared/model';
import type { CurrentStep, Exchange } from '../shared/model';
import type { Answer, PluginStatus, Position, Question, QuizActivity, SavedExchange, Tour } from '../shared/protocol';
import { TourExchanges } from '../shared/tourExchanges';

const POLL_MS = 750;
const FRESH_TOUR_MS = 10 * 60 * 1000;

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
  private recallActive = false;
  private recallItems: RecallItem[] = [];
  private activities: QuizActivity[] = [];
  private activityItems: RecallItem[] = [];
  private readonly activityFeedback = new Map<string, ActivityFeedback>();
  private readonly activityAttempts = new Map<string, number>();
  private readonly activityResponses = new Map<string, string>();
  private readonly checkedItems = new Set<string>();
  private recallFeedback: { pending: boolean; text?: string } | undefined;
  private recallFeedbackAt: number | undefined;
  private historyScope: HistoryScope = 'project';
  private onboardingDismissed = false;
  private isEditingProfile = false;
  private plugin: PluginStatus = 'enabled';
  private savedTheme: CliTheme | undefined;
  private readonly startedAt = Date.now();
  private readonly seen = new Map<string, number>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private isPolling = false;
  private readonly log: (line: string) => void;

  constructor(private readonly options: PlayerOptions) {
    this.history = new HistoryStore(options.folders);
    this.learning = new LearningStore(LEARNING_FILE, () => {
      if (!this.recallActive) {
        this.changed();
      }
    });
    this.log = options.onLog ?? (() => undefined);
  }

  async start(): Promise<void> {
    const state = await readCliState();
    this.onboardingDismissed = state.onboardingDismissed === true;
    this.historyScope = state.historyScope === 'all' ? 'all' : 'project';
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
    const quiz = quizSettingsOf(this.profiles.profile);
    const recall: RecallState | undefined =
      quiz.enabled && this.recallActive && (this.recallItems.length > 0 || this.activities.length > 0)
        ? {
            active: true,
            mode: 'tour',
            title: this.tour?.title,
            activities: this.tour
              ? activityViews(
                  this.tour.sessionId,
                  this.tour.id,
                  this.activities,
                  this.activityItems,
                  this.activityFeedback,
                  this.checkedItems,
                )
              : [],
            items: this.recallItems.map((item) => ({
              ...recallView(item),
              feedback: this.activityFeedback.get(item.id),
              checked: this.checkedItems.has(item.id),
            })),
            feedback: this.recallFeedback,
          }
        : undefined;
    return {
      tour: this.tour,
      index: this.index,
      current: this.current,
      isReplay: this.isReplay,
      exchanges: this.exchanges.all,
      canAsk: this.canAsk(),
      askContext: this.focus
        ? `Asking about ${basename(this.focus.file)}, ${lineLabel(this.focus.line, this.focus.endLine)}`
        : 'Start a tour or open a file to ask about code',
      profile: this.profiles.profile,
      onboardingDismissed: this.onboardingDismissed,
      isEditingProfile: this.isEditingProfile,
      history: this.history.sessions,
      historyScope: this.historyScope,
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
    };
  }

  async goTo(index: number): Promise<void> {
    const tour = this.tour;
    if (!tour) {
      return;
    }
    this.recallActive = false;
    this.recallItems = [];
    this.activities = [];
    this.activityItems = [];
    this.activityFeedback.clear();
    this.activityAttempts.clear();
    this.activityResponses.clear();
    this.checkedItems.clear();
    this.recallFeedback = undefined;
    this.recallFeedbackAt = undefined;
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
      if (await this.startRecall()) {
        return;
      }
      await this.end();
      return;
    }
    await this.goTo(this.index + 1);
  }

  private async startRecall(): Promise<boolean> {
    const tour = this.tour;
    const quiz = quizSettingsOf(this.profiles.profile);
    if (!quiz.enabled || !tour || this.recallActive) {
      return false;
    }
    const plan = planQuiz(tour, quiz.questions, Date.now());
    if (plan.activities.length === 0 && plan.recall.length === 0) {
      return false;
    }
    const seeded = await this.learning
      .seedItems([...plan.recall, ...plan.activityItems])
      .catch(() => undefined);
    if (!seeded || this.tour !== tour) {
      return false;
    }
    const byId = new Map(seeded.map((item) => [item.id, item]));
    this.recallItems = plan.recall.map((item) => byId.get(item.id) ?? item);
    this.activities = plan.activities;
    this.activityItems = plan.activityItems.map((item) => byId.get(item.id) ?? item);
    this.activityFeedback.clear();
    this.activityAttempts.clear();
    this.activityResponses.clear();
    this.checkedItems.clear();
    this.recallActive = true;
    this.recallFeedback = undefined;
    this.recallFeedbackAt = undefined;
    this.changed();
    return true;
  }

  closeRecall(): void {
    if (!this.recallActive) {
      return;
    }
    this.recallActive = false;
    this.recallItems = [];
    this.activities = [];
    this.activityItems = [];
    this.activityFeedback.clear();
    this.activityAttempts.clear();
    this.activityResponses.clear();
    this.checkedItems.clear();
    this.recallFeedback = undefined;
    this.recallFeedbackAt = undefined;
    this.changed();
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
    if (!isRecallRating(rating)) {
      return;
    }
    const updated = await this.learning.record(id, answer, rating);
    if (!updated) {
      return;
    }
    this.activityItems = this.activityItems.map((item) => (item.id === updated.id ? updated : item));
    this.checkedItems.add(id);
    this.changed();
  }

  async checkActivity(id: string, answer: string): Promise<void> {
    const tour = this.tour;
    if (!this.recallActive || !tour) {
      return;
    }
    const recall = this.recallItems.find((item) => item.id === id);
    const activity = this.activities.find(
      (candidate) => activityId(tour.sessionId, tour.id, candidate.id) === id,
    );
    const item = recall ?? this.activityItems.find((candidate) => candidate.id === id);
    const response = answer.trim();
    if ((!recall && !activity) || !item || !response) {
      return;
    }
    this.activityResponses.set(id, response);
    const attempt = (this.activityAttempts.get(id) ?? 0) + 1;
    this.activityAttempts.set(id, attempt);
    this.activityFeedback.set(id, { pending: true });
    const stepIndex = recall ? recall.step : activity?.step;
    const step =
      tour && stepIndex !== undefined && stepIndex >= 0 && stepIndex < tour.steps.length
        ? tour.steps[stepIndex]
        : undefined;
    const file = step?.file ?? item.file;
    const line = step?.line ?? item.line;
    if (!file || line === undefined) {
      this.activityFeedback.set(id, {
        pending: false,
        verdict: 'retry',
        text: 'Braniac could not find the code for this question. Try the tour again.',
      });
      this.changed();
      return;
    }
    const prompt = recall ? recall.question : activity!.prompt;
    const model = recall
      ? recall.answer
      : activity!.kind === 'what-breaks'
        ? activity!.payload.answer
        : activity!.explain;
    const why = recall ? undefined : activity!.explain;
    const asked: Question = {
      id: `activity-${Date.now()}`,
      tourId: tour?.id,
      tourTitle: tour?.title,
      question: prompt,
      file,
      line,
      endLine: step?.endLine ?? item.endLine ?? line,
      step: stepIndex !== undefined ? stepIndex + 1 : undefined,
      total: tour?.steps.length,
      code: item.code ?? step?.source ?? step?.code,
      stepTitle: step?.title,
      section: tour && stepIndex !== undefined ? sectionAt(sectionsOf(tour), stepIndex)?.title : undefined,
      activity: {
        id,
        kind: recall ? 'recall' : activity!.kind,
        prompt,
        model,
        why,
        response,
        attempt,
      },
      askedAt: Date.now(),
    };
    await writeJson(sessionFile(item.sessionId, 'question.json'), asked);
    this.changed();
  }

  async requestRecallFeedback(items: unknown): Promise<void> {
    const feedback = recallFeedbackFrom(items);
    const sessionId = this.tour?.sessionId ?? this.sessionId;
    const focus = this.focus;
    if (feedback.length === 0 || !sessionId || !focus || this.recallFeedback?.pending) {
      return;
    }
    const at = Date.now();
    const step = this.tour?.steps[this.index];
    const asked: Question = {
      id: `recall-${at}`,
      tourId: this.tour?.id,
      tourTitle: this.tour?.title,
      question: 'How did I do on the recall quiz?',
      file: focus.file,
      line: focus.line + 1,
      endLine: focus.endLine + 1,
      step: this.tour ? this.index + 1 : undefined,
      total: this.tour?.steps.length,
      stepTitle: step?.title,
      section: this.tour ? sectionAt(sectionsOf(this.tour), this.index)?.title : undefined,
      recall: feedback,
      askedAt: at,
    };
    await writeJson(sessionFile(sessionId, 'question.json'), asked);
    this.recallFeedback = { pending: true };
    this.recallFeedbackAt = at;
    this.changed();
  }

  async prev(): Promise<void> {
    if (this.tour) {
      await this.goTo(this.index - 1);
    }
  }

  async end(): Promise<void> {
    const tour = this.tour;
    if (tour) {
      this.endedTours.add(tour.id);
    }
    const quiz = quizSettingsOf(this.profiles.profile);
    if (quiz.enabled && tour && (tour.recall?.length || tour.activities?.length) && this.recallActive) {
      const plan = planQuiz(tour, quiz.questions, Date.now());
      await this.learning
        .seedItems([...plan.recall, ...plan.activityItems])
        .catch(() => undefined);
    }
    this.exchanges.clearTimers();
    this.tour = undefined;
    this.current = undefined;
    this.focus = undefined;
    this.isReplay = false;
    this.recallActive = false;
    this.recallItems = [];
    this.activities = [];
    this.activityItems = [];
    this.activityFeedback.clear();
    this.activityAttempts.clear();
    this.activityResponses.clear();
    this.checkedItems.clear();
    this.recallFeedback = undefined;
    this.recallFeedbackAt = undefined;
    if (tour) {
      await this.writePosition({ tourId: tour.id, ended: true, updatedAt: Date.now() });
      this.log(`Tour ended · ${tour.title}`);
    }
    const next = this.queue.shift();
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
    await this.persistCliState();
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
      this.queue.push(tour);
      this.queue.sort((a, b) => a.createdAt - b.createdAt);
      this.exchanges.remember(tour.sessionId, tour.id);
      this.changed();
      return;
    }
    this.tour = tour;
    this.sessionId = tour.sessionId;
    this.isReplay = isReplay;
    this.index = 0;
    this.recallActive = false;
    this.recallItems = [];
    this.activities = [];
    this.activityItems = [];
    this.activityFeedback.clear();
    this.activityAttempts.clear();
    this.activityResponses.clear();
    this.checkedItems.clear();
    this.recallFeedback = undefined;
    this.recallFeedbackAt = undefined;
    this.exchanges.select(tour.sessionId, tour.id);
    this.exchanges.replace(exchanges);
    await this.goTo(0);
  }

  private async showAnswer(sessionId: string, answer: Answer): Promise<void> {
    if (answer.activity) {
      const id = answer.activity.id;
      const tour = this.tour;
      const recall = this.recallItems.find((item) => item.id === id);
      const activity = tour
        ? this.activities.find((candidate) => activityId(tour.sessionId, tour.id, candidate.id) === id)
        : undefined;
      if (!tour || tour.sessionId !== sessionId || (!recall && !activity)) {
        return;
      }
      const feedback = answer.activity;
      this.activityFeedback.set(feedback.id, {
        pending: false,
        text: answer.text,
        verdict: feedback.verdict,
      });
      if (feedback.verdict === 'correct') {
        const attempt = this.activityAttempts.get(feedback.id) ?? 1;
        const rating = attempt <= 1 ? 'got-it' : 'shaky';
        const response = this.activityResponses.get(feedback.id) ?? answer.text;
        const updated = await this.learning.record(feedback.id, response, rating);
        if (updated) {
          if (recall) {
            this.recallItems = this.recallItems.map((item) => (item.id === updated.id ? updated : item));
          } else {
            this.activityItems = this.activityItems.map((item) => (item.id === updated.id ? updated : item));
          }
        }
        this.checkedItems.add(feedback.id);
      }
      this.changed();
      return;
    }
    if (
      this.recallActive &&
      this.recallFeedback?.pending &&
      this.tour?.sessionId === sessionId &&
      answer.at >= (this.recallFeedbackAt ?? 0)
    ) {
      this.recallFeedback = { pending: false, text: answer.text };
      this.recallFeedbackAt = undefined;
      this.changed();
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
            Date.now() - tour.createdAt < FRESH_TOUR_MS &&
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
    } finally {
      this.isPolling = false;
    }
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
