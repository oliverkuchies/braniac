import type { LearningStore } from './learningStore';
import type { Answer, CheckFeedback, Question, QuizActivity, Tour } from './protocol';
import type { Exchange, RecallState } from './model';
import { sectionAt, sectionsOf } from './model';
import { activityViews, askedSteps, planQuiz, questionsForStep, type QuizSignals } from './activities';
import {
  activityId,
  isRecallRating,
  recallFeedbackFrom,
  recallItemsFor,
  recallView,
  type RecallItem,
  type RecallView,
} from './recall';
import type { QuizSettings } from './topics';

export const CHECK_TIMEOUT_MS = 60_000;

export const STALE_CHECK_TEXT =
  "Braniac didn't reply. Claude picks this up once its session is idle. Check again, or compare your answer with the model answer.";

export const STALE_COACH_TEXT =
  "Braniac didn't reply. Claude picks this up once its session is idle; check the Claude Code terminal.";

const COACH_TIMER = '\u0000coach';
const MAX_ASKED = 5;

export type QuizHost = {
  learning: LearningStore;
  writeQuestion(sessionId: string, question: Question): Promise<void>;
  onChange(isNewStep: boolean): void;
  exchanges(): Exchange[];
  graderSession(): string | undefined;
  now?: () => number;
  checkTimeoutMs?: number;
};

export type CoachAnchor = Pick<Question, 'file' | 'line' | 'endLine' | 'step' | 'total' | 'stepTitle' | 'section'>;

type Found = { item: RecallItem; activity?: QuizActivity };

type Extra = Pick<RecallView, 'answeredEarly'>;

export class QuizSession {
  private tour: Tour | undefined;
  private startedAt: number | undefined;
  private active = false;
  private recallItems: RecallItem[] = [];
  private activities: QuizActivity[] = [];
  private activityItems: RecallItem[] = [];
  private quickItems: RecallItem[] | undefined;
  private early = new Set<string>();
  private readonly feedback = new Map<string, CheckFeedback>();
  private readonly attempts = new Map<string, number>();
  private readonly responses = new Map<string, string>();
  private readonly graders = new Map<string, string>();
  private readonly checked = new Set<string>();
  private coach: { pending: boolean; text?: string } | undefined;
  private coachAt: number | undefined;
  private coachSession: string | undefined;
  private result = false;
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(private readonly host: QuizHost) {}

  get isActive(): boolean {
    return this.active;
  }

  reset(tour?: Tour): void {
    this.clearTimers();
    this.tour = tour;
    this.startedAt = tour ? this.now() : undefined;
    this.active = false;
    this.recallItems = [];
    this.activities = [];
    this.activityItems = [];
    this.quickItems = undefined;
    this.early = new Set();
    this.feedback.clear();
    this.attempts.clear();
    this.responses.clear();
    this.graders.clear();
    this.checked.clear();
    this.clearCoach();
    this.result = false;
  }

  hide(): void {
    this.active = false;
    this.result = false;
    this.clearCoach();
  }

  close(): void {
    if (!this.active) {
      return;
    }
    this.hide();
    this.host.onChange(true);
  }

  dispose(): void {
    this.clearTimers();
  }

  async startQuiz(settings: QuizSettings): Promise<boolean> {
    const tour = this.tour;
    if (!settings.enabled || !tour || this.active) {
      return false;
    }
    const now = this.now();
    const plan = planQuiz(tour, settings.questions, now, this.signals(tour));
    if (plan.activities.length === 0 && plan.recall.length === 0) {
      return false;
    }
    const seeded = await this.host.learning
      .seedItems([...plan.recall, ...plan.activityItems], now)
      .catch(() => undefined);
    if (!seeded || this.tour !== tour) {
      return false;
    }
    const byId = new Map(seeded.map((item) => [item.id, item]));
    this.recallItems = plan.recall.map((item) => byId.get(item.id) ?? item);
    this.activities = plan.activities;
    this.activityItems = plan.activityItems.map((item) => byId.get(item.id) ?? item);
    this.early = new Set(this.recallItems.map((item) => item.id).filter((id) => this.checked.has(id)));
    this.active = true;
    this.result = false;
    this.clearCoach();
    await this.completeTour();
    this.host.onChange(true);
    return true;
  }

  async seedOnEnd(settings: QuizSettings, include: boolean): Promise<void> {
    const tour = this.tour;
    if (!settings.enabled || !tour || !include || !(tour.recall?.length || tour.activities?.length)) {
      return;
    }
    const plan = planQuiz(tour, settings.questions, this.now(), this.signals(tour));
    await this.host.learning.seedItems([...plan.recall, ...plan.activityItems]).catch(() => undefined);
  }

  state(goal?: string): RecallState | undefined {
    const tour = this.tour;
    if (!this.active || !tour || (this.recallItems.length === 0 && this.activities.length === 0)) {
      return undefined;
    }
    return {
      active: true,
      mode: 'tour',
      title: tour.title,
      goal,
      activities: activityViews(
        tour.sessionId,
        tour.id,
        this.activities,
        this.activityItems.map((item) => this.host.learning.get(item.id) ?? item),
        this.feedback,
        this.checked,
      ),
      items: this.recallItems.map((item) => this.view(item, { answeredEarly: this.early.has(item.id) })),
      feedback: this.coach,
      result: this.result,
      reward: this.host.learning.quizReward(tour.sessionId, tour.id, this.startedAt ?? 0),
    };
  }

  quickCheck(index: number): RecallView | undefined {
    const tour = this.tour;
    if (!tour || this.active) {
      return undefined;
    }
    this.quickItems ??= recallItemsFor(tour, this.now());
    const item = this.quickItems.find((candidate) => candidate.step === index);
    return item ? this.view(item, {}) : undefined;
  }

  async check(id: string, answer: string): Promise<void> {
    const response = answer.trim();
    const found = this.find(id);
    if (!found || !response) {
      return;
    }
    const { item, activity } = found;
    const now = this.now();
    const tour = this.tour;
    const own = tour && item.sessionId === tour.sessionId && item.tourId === tour.id ? tour : undefined;
    const session = tour?.sessionId ?? this.host.graderSession() ?? item.sessionId;
    await this.ensureSeeded(item);
    await this.host.learning.markAttempted(id, now);
    const attempt = (this.attempts.get(id) ?? 0) + 1;
    this.attempts.set(id, attempt);
    this.responses.set(id, response);
    this.graders.set(id, session);
    const stepIndex = activity ? activity.step : item.step;
    const step =
      own && stepIndex !== undefined && stepIndex >= 0 && stepIndex < own.steps.length
        ? own.steps[stepIndex]
        : undefined;
    const file = step?.file ?? item.file;
    const line = step?.line ?? item.line;
    if (!file || line === undefined) {
      this.feedback.set(id, {
        pending: false,
        verdict: 'retry',
        text: 'Braniac could not find the code for this question. Try the tour again.',
      });
      this.host.onChange(false);
      return;
    }
    this.feedback.set(id, { pending: true });
    this.arm(id, () => {
      this.feedback.set(id, { pending: false, stale: true, text: STALE_CHECK_TEXT });
    });
    const prompt = activity ? activity.prompt : item.question;
    const model = activity
      ? activity.kind === 'what-breaks'
        ? activity.payload.answer
        : activity.explain
      : item.answer;
    const asked = own ? questionsForStep(own, this.host.exchanges(), stepIndex) : [];
    const question: Question = {
      id: `activity-${now}`,
      tourId: item.tourId,
      tourTitle: own?.title ?? item.tourTitle,
      question: prompt,
      file,
      line,
      endLine: step?.endLine ?? item.endLine ?? line,
      step: own && stepIndex !== undefined ? stepIndex + 1 : undefined,
      total: own?.steps.length,
      code: item.code ?? step?.source ?? step?.code,
      stepTitle: step?.title,
      section: own && stepIndex !== undefined ? sectionAt(sectionsOf(own), stepIndex)?.title : undefined,
      activity: {
        id,
        kind: activity ? activity.kind : 'recall',
        prompt,
        model,
        why: activity ? activity.explain : undefined,
        response,
        attempt,
      },
      asked: asked.length > 0 ? asked : undefined,
      askedAt: now,
    };
    await this.host.writeQuestion(session, question);
    this.host.onChange(false);
  }

  async rate(id: string, answer: string, rating: unknown): Promise<void> {
    if (!isRecallRating(rating)) {
      return;
    }
    const found = this.find(id);
    if (!found) {
      return;
    }
    await this.ensureSeeded(found.item);
    const updated = await this.host.learning.record(id, answer, rating, this.now());
    if (!updated) {
      return;
    }
    this.checked.add(id);
    this.disarm(id);
    const entry = this.feedback.get(id);
    if (entry?.pending) {
      this.feedback.set(id, { ...entry, pending: false });
    }
    await this.completeTour();
    this.host.onChange(false);
  }

  async onAnswer(sessionId: string, answer: Answer): Promise<boolean> {
    if (answer.activity) {
      const id = answer.activity.id;
      const found = this.find(id);
      const grader = this.graders.get(id) ?? this.tour?.sessionId;
      if (!found || grader !== sessionId) {
        return true;
      }
      const verdict =
        answer.activity.verdict === 'correct' || answer.activity.verdict === 'close' ? answer.activity.verdict : 'retry';
      this.disarm(id);
      this.feedback.set(id, { pending: false, text: answer.text, verdict });
      if (verdict === 'correct') {
        const attempt = this.attempts.get(id) ?? 1;
        const rating = attempt <= 1 ? 'got-it' : 'shaky';
        const response = this.responses.get(id) ?? answer.text;
        await this.ensureSeeded(found.item);
        await this.host.learning.record(id, response, rating, this.now());
        this.checked.add(id);
      }
      await this.completeTour();
      this.host.onChange(false);
      return true;
    }
    if (
      this.active &&
      this.coach?.pending &&
      sessionId === this.coachSession &&
      answer.at >= (this.coachAt ?? 0)
    ) {
      this.coach = { pending: false, text: answer.text };
      this.coachAt = undefined;
      this.disarm(COACH_TIMER);
      this.host.onChange(false);
      return true;
    }
    return false;
  }

  async requestCoach(items: unknown, anchor: CoachAnchor | undefined): Promise<void> {
    const feedback = recallFeedbackFrom(items);
    const tour = this.tour;
    const session = tour?.sessionId ?? this.host.graderSession();
    if (feedback.length === 0 || !session || !anchor || this.coach?.pending) {
      return;
    }
    const at = this.now();
    const asked = this.host
      .exchanges()
      .map((exchange) => exchange.question)
      .filter((question): question is string => typeof question === 'string' && question.trim() !== '')
      .slice(-MAX_ASKED);
    const question: Question = {
      id: `recall-${at}`,
      tourId: tour?.id,
      tourTitle: tour?.title,
      question: 'How did I do on the recall quiz?',
      ...anchor,
      recall: feedback,
      asked: asked.length > 0 ? asked : undefined,
      askedAt: at,
    };
    await this.host.writeQuestion(session, question);
    this.coach = { pending: true };
    this.coachAt = at;
    this.coachSession = session;
    this.arm(COACH_TIMER, () => {
      this.coach = { pending: false, text: STALE_COACH_TEXT };
      this.coachAt = undefined;
    });
    this.host.onChange(false);
  }

  async skip(): Promise<void> {
    const tour = this.tour;
    if (!tour || !this.active) {
      return;
    }
    const since = this.startedAt ?? this.now();
    const reward = this.host.learning.quizReward(tour.sessionId, tour.id, since);
    if (reward.completed || reward.skipped) {
      this.showResult();
      return;
    }
    if (reward.answered > 0) {
      this.close();
      return;
    }
    await this.host.learning.skipQuiz(tour.sessionId, tour.id, since);
    this.showResult();
  }

  showResult(): void {
    this.result = true;
    this.host.onChange(true);
  }

  async confirmLeave(): Promise<boolean> {
    const tour = this.tour;
    if (!tour || !this.active) {
      return false;
    }
    const since = this.startedAt ?? this.now();
    const reward = this.host.learning.quizReward(tour.sessionId, tour.id, since);
    if (reward.completed || reward.skipped) {
      return false;
    }
    const recorded = await this.host.learning.skipQuiz(tour.sessionId, tour.id, since);
    if (!recorded) {
      return false;
    }
    this.host.onChange(false);
    return true;
  }

  private signals(tour: Tour): QuizSignals {
    return {
      asked: askedSteps(tour, this.host.exchanges()),
      answered: new Set(this.attempts.keys()),
    };
  }

  private view(item: RecallItem, extra: Extra): RecallView {
    const current = this.host.learning.get(item.id) ?? item;
    const base = recallView(current);
    const feedback = this.feedback.get(item.id);
    const checked = this.checked.has(item.id);
    return {
      ...base,
      tries: this.attempts.get(item.id),
      reward: checked ? (feedback?.reward ?? base.reward) : undefined,
      feedback,
      checked,
      ...extra,
    };
  }

  private find(id: string): Found | undefined {
    const tour = this.tour;
    const recall = this.recallItems.find((item) => item.id === id);
    if (recall) {
      return { item: recall };
    }
    const activity = tour
      ? this.activities.find((candidate) => activityId(tour.sessionId, tour.id, candidate.id) === id)
      : undefined;
    const activityItem = activity ? this.activityItems.find((item) => item.id === id) : undefined;
    if (activity && activityItem) {
      return { item: activityItem, activity };
    }
    const quick = this.quickItems?.find((item) => item.id === id);
    return quick ? { item: quick } : undefined;
  }

  private async ensureSeeded(item: RecallItem): Promise<void> {
    if (!this.host.learning.get(item.id)) {
      await this.host.learning.seedItems([item], this.now()).catch(() => undefined);
    }
  }

  private async completeTour(): Promise<void> {
    const tour = this.tour;
    if (!tour || !this.active) {
      return;
    }
    const ids = [...this.recallItems, ...this.activityItems].map((item) => item.id);
    await this.host.learning.completeQuiz(tour.sessionId, tour.id, ids).catch(() => false);
  }

  private arm(key: string, onTimeout: () => void): void {
    this.disarm(key);
    const timer = setTimeout(() => {
      this.timers.delete(key);
      onTimeout();
      this.host.onChange(false);
    }, this.host.checkTimeoutMs ?? CHECK_TIMEOUT_MS);
    timer.unref?.();
    this.timers.set(key, timer);
  }

  private disarm(key: string): void {
    const timer = this.timers.get(key);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(key);
    }
  }

  private clearCoach(): void {
    this.disarm(COACH_TIMER);
    this.coach = undefined;
    this.coachAt = undefined;
    this.coachSession = undefined;
  }

  private clearTimers(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }

  private now(): number {
    return this.host.now?.() ?? Date.now();
  }
}
