import { activityViews, askedSteps, planQuiz, questionsForStep, type QuizPlan, type QuizSignals } from './activities';
import type { LearningStore } from './learningStore';
import type { Exchange, RecallState } from './model';
import { sectionAt, sectionsOf } from './model';
import type { Answer, CheckFeedback, CheckVerdict, Question, QuizActivity, Tour, TourStep } from './protocol';
import {
  activityId,
  isRecallRating,
  recallFeedbackFrom,
  type RecallFeedbackItem,
  type RecallItem,
  recallItemsFor,
  type RecallView,
  recallView,
} from './recall';
import type { QuizSettings } from './topics';

export const CHECK_TIMEOUT_MS = 60_000;

export const STALE_CHECK_TEXT =
  "Braniac didn't reply in time. The background Claude subagent may still be working; check again, or compare your answer with the model answer.";

export const STALE_COACH_TEXT =
  "Braniac didn't reply in time. The background Claude subagent may still be working; check again shortly.";

const COACH_TIMER = '\u0000coach';
const MAX_ASKED = 5;
const MISSING_CODE_TEXT = 'Braniac could not find the code for this question. Try the tour again.';
const RECALL_QUESTION = 'How did I do on the recall quiz?';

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

type CoachState = {
  pending: boolean;
  text?: string;
};

type QuestionTourFields = {
  id?: string;
  title?: string;
};

type ItemLocation = {
  file: string;
  line: number;
};

type QuestionInput = {
  id: string;
  now: number;
  item: RecallItem;
  activity?: QuizActivity;
  own?: Tour;
  stepIndex?: number;
  step?: TourStep;
  file: string;
  line: number;
  prompt: string;
  model: string;
  response: string;
  attempt: number;
  asked: string[];
};

function ownTourFor(tour: Tour | undefined, item: RecallItem): Tour | undefined {
  if (!tour) {
    return undefined;
  }
  if (item.sessionId !== tour.sessionId) {
    return undefined;
  }
  if (item.tourId !== tour.id) {
    return undefined;
  }
  return tour;
}

function stepIndexOf(item: RecallItem, activity: QuizActivity | undefined): number | undefined {
  if (!activity) {
    return item.step;
  }
  return activity.step;
}

function stepFor(own: Tour | undefined, stepIndex: number | undefined): TourStep | undefined {
  if (!own) {
    return undefined;
  }
  if (stepIndex === undefined) {
    return undefined;
  }
  if (stepIndex < 0) {
    return undefined;
  }
  if (stepIndex >= own.steps.length) {
    return undefined;
  }
  return own.steps[stepIndex];
}

function promptOf(item: RecallItem, activity: QuizActivity | undefined): string {
  if (activity) {
    return activity.prompt;
  }
  return item.question;
}

function modelAnswer(item: RecallItem, activity: QuizActivity | undefined): string {
  if (!activity) {
    return item.answer;
  }
  if (activity.kind === 'what-breaks') {
    return activity.payload.answer;
  }
  if (activity.kind === 'sql-build') {
    return activity.payload.answer;
  }
  return activity.explain;
}

function resolveVerdict(verdict: CheckVerdict): CheckVerdict {
  if (verdict === 'correct') {
    return 'correct';
  }
  if (verdict === 'close') {
    return 'close';
  }
  return 'retry';
}

function attemptRating(attempt: number): 'got-it' | 'shaky' {
  if (attempt <= 1) {
    return 'got-it';
  }
  return 'shaky';
}

function questionStep(own: Tour | undefined, stepIndex: number | undefined): number | undefined {
  if (!own) {
    return undefined;
  }
  if (stepIndex === undefined) {
    return undefined;
  }
  return stepIndex + 1;
}

function questionSection(own: Tour | undefined, stepIndex: number | undefined): string | undefined {
  if (!own) {
    return undefined;
  }
  if (stepIndex === undefined) {
    return undefined;
  }
  const sections = sectionsOf(own);
  const section = sectionAt(sections, stepIndex);
  return section?.title;
}

function nonEmptyList(values: string[]): string[] | undefined {
  if (values.length === 0) {
    return undefined;
  }
  return values;
}

function questionKind(activity: QuizActivity | undefined): string {
  if (!activity) {
    return 'recall';
  }
  return activity.kind;
}

function questionWhy(activity: QuizActivity | undefined): string | undefined {
  if (!activity) {
    return undefined;
  }
  return activity.explain;
}

function questionTourTitle(own: Tour | undefined, item: RecallItem): string {
  if (!own) {
    return item.tourTitle;
  }
  const title = own.title;
  if (title !== undefined) {
    return title;
  }
  return item.tourTitle;
}

function questionTotal(own: Tour | undefined): number | undefined {
  if (!own) {
    return undefined;
  }
  return own.steps.length;
}

function stepEndLine(step: TourStep | undefined): number | undefined {
  if (!step) {
    return undefined;
  }
  return step.endLine;
}

function questionEndLine(item: RecallItem, step: TourStep | undefined, line: number): number {
  const stepEnd = stepEndLine(step);
  if (stepEnd !== undefined) {
    return stepEnd;
  }
  const itemEnd = item.endLine;
  if (itemEnd !== undefined) {
    return itemEnd;
  }
  return line;
}

function questionCode(item: RecallItem, step: TourStep | undefined): string | undefined {
  const itemCode = item.code;
  if (itemCode !== undefined) {
    return itemCode;
  }
  if (!step) {
    return undefined;
  }
  if (step.source !== undefined) {
    return step.source;
  }
  return step.code;
}

function questionStepTitle(step: TourStep | undefined): string | undefined {
  if (!step) {
    return undefined;
  }
  return step.title;
}

function stepFile(step: TourStep | undefined): string | undefined {
  if (!step) {
    return undefined;
  }
  return step.file;
}

function stepLine(step: TourStep | undefined): number | undefined {
  if (!step) {
    return undefined;
  }
  return step.line;
}

function resolveLocation(item: RecallItem, step: TourStep | undefined): ItemLocation | undefined {
  const stepFileValue = stepFile(step);
  let file = stepFileValue;
  if (file === undefined) {
    file = item.file;
  }
  const stepLineValue = stepLine(step);
  let line = stepLineValue;
  if (line === undefined) {
    line = item.line;
  }
  if (!file) {
    return undefined;
  }
  if (line === undefined) {
    return undefined;
  }
  return { file, line };
}

function buildQuestion(input: QuestionInput): Question {
  return {
    id: `activity-${input.now}`,
    tourId: input.item.tourId,
    tourTitle: questionTourTitle(input.own, input.item),
    question: input.prompt,
    file: input.file,
    line: input.line,
    endLine: questionEndLine(input.item, input.step, input.line),
    step: questionStep(input.own, input.stepIndex),
    total: questionTotal(input.own),
    code: questionCode(input.item, input.step),
    stepTitle: questionStepTitle(input.step),
    section: questionSection(input.own, input.stepIndex),
    activity: {
      id: input.id,
      kind: questionKind(input.activity),
      prompt: input.prompt,
      model: input.model,
      why: questionWhy(input.activity),
      response: input.response,
      attempt: input.attempt,
    },
    asked: nonEmptyList(input.asked),
    askedAt: input.now,
  };
}

function tourQuestionFields(tour: Tour | undefined): QuestionTourFields {
  if (!tour) {
    return {};
  }
  return { id: tour.id, title: tour.title };
}

function isEmptyPlan(plan: QuizPlan): boolean {
  return plan.activities.length === 0 && plan.recall.length === 0;
}

function hasEntries<T>(items: T[] | undefined): boolean {
  if (!items) {
    return false;
  }
  return items.length > 0;
}

function shouldSeedOnEnd(settings: QuizSettings, tour: Tour, include: boolean): boolean {
  if (!settings.enabled) {
    return false;
  }
  if (!include) {
    return false;
  }
  if (hasEntries(tour.recall)) {
    return true;
  }
  return hasEntries(tour.activities);
}

function buildItemMap(items: RecallItem[]): Map<string, RecallItem> {
  const entries: [string, RecallItem][] = items.map((item) => [item.id, item]);
  return new Map(entries);
}

function mapPlanItems(items: RecallItem[], byId: Map<string, RecallItem>): RecallItem[] {
  return items.map((item) => byId.get(item.id) ?? item);
}

function isNonEmptyQuestion(question: string | undefined): question is string {
  if (typeof question !== 'string') {
    return false;
  }
  return question.trim() !== '';
}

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
  private coach: CoachState | undefined;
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
    if (tour) {
      this.startedAt = this.now();
    } else {
      this.startedAt = undefined;
    }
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
    if (!tour) {
      return false;
    }
    if (!this.quizEnabled(settings)) {
      return false;
    }
    const now = this.now();
    const signals = this.signals(tour);
    const plan = planQuiz(tour, settings.questions, now, signals);
    if (isEmptyPlan(plan)) {
      return false;
    }
    const seedList = [...plan.recall, ...plan.activityItems];
    const seeded = await this.learning.seedItems(seedList, now).catch(() => undefined);
    if (!this.acceptSeed(seeded, tour)) {
      return false;
    }
    this.applyPlan(plan, seeded);
    this.active = true;
    this.result = false;
    this.clearCoach();
    await this.completeTour();
    this.host.onChange(true);
    return true;
  }

  async seedOnEnd(settings: QuizSettings, include: boolean): Promise<void> {
    const tour = this.tour;
    if (!tour || !shouldSeedOnEnd(settings, tour, include)) {
      return;
    }
    const now = this.now();
    const signals = this.signals(tour);
    const plan = planQuiz(tour, settings.questions, now, signals);
    const seedList = [...plan.recall, ...plan.activityItems];
    await this.learning.seedItems(seedList).catch(() => undefined);
  }

  state(goal?: string): RecallState | undefined {
    const tour = this.tour;
    if (!tour) {
      return undefined;
    }
    if (!this.hasVisibleState()) {
      return undefined;
    }
    const activityItems = this.activityItems.map((item) => this.resolveItem(item));
    const activities = activityViews(
      tour.sessionId,
      tour.id,
      this.activities,
      activityItems,
      this.feedback,
      this.checked,
    );
    const items = this.recallItems.map((item) => this.view(item, { answeredEarly: this.early.has(item.id) }));
    const reward = this.learning.quizReward(tour.sessionId, tour.id, this.startedAt ?? 0);
    return {
      active: true,
      mode: 'tour',
      title: tour.title,
      goal,
      activities,
      items,
      feedback: this.coach,
      result: this.result,
      reward,
    };
  }

  quickCheck(index: number): RecallView | undefined {
    const tour = this.tour;
    if (!tour) {
      return undefined;
    }
    if (this.active) {
      return undefined;
    }
    const now = this.now();
    this.quickItems ??= recallItemsFor(tour, now);
    const item = this.quickItems.find((candidate) => candidate.step === index);
    if (!item) {
      return undefined;
    }
    return this.view(item, {});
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
    const own = ownTourFor(tour, item);
    const session = this.sessionFor(tour, item);
    await this.ensureSeeded(item);
    await this.learning.markAttempted(id, now);
    const attempt = this.recordAttempt(id, response, session);
    const stepIndex = stepIndexOf(item, activity);
    const step = stepFor(own, stepIndex);
    const location = resolveLocation(item, step);
    if (!location) {
      this.markMissingCheck(id);
      return;
    }
    this.beginCheck(id);
    const prompt = promptOf(item, activity);
    const model = modelAnswer(item, activity);
    const asked = this.askedFor(own, stepIndex);
    const question = buildQuestion({
      id,
      now,
      item,
      activity,
      own,
      stepIndex,
      step,
      file: location.file,
      line: location.line,
      prompt,
      model,
      response,
      attempt,
      asked,
    });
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
    const now = this.now();
    const updated = await this.learning.record(id, answer, rating, now);
    if (!updated) {
      return;
    }
    this.checked.add(id);
    this.disarm(id);
    this.clearPendingFeedback(id);
    await this.completeTour();
    this.host.onChange(false);
  }

  async onAnswer(sessionId: string, answer: Answer): Promise<boolean> {
    const activity = answer.activity;
    if (activity) {
      return this.onActivityAnswer(sessionId, answer, activity);
    }
    return this.onCoachAnswer(sessionId, answer);
  }

  async requestCoach(items: unknown, anchor: CoachAnchor | undefined): Promise<void> {
    const feedback = recallFeedbackFrom(items);
    const tour = this.tour;
    const session = this.coachSessionFor(tour);
    if (!anchor) {
      return;
    }
    if (!session) {
      return;
    }
    if (!this.shouldRequestCoach(feedback)) {
      return;
    }
    const at = this.now();
    const asked = this.askedQuestions();
    const tourFields = tourQuestionFields(tour);
    const question: Question = {
      id: `recall-${at}`,
      tourId: tourFields.id,
      tourTitle: tourFields.title,
      question: RECALL_QUESTION,
      ...anchor,
      recall: feedback,
      asked: nonEmptyList(asked),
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
    const tour = this.activeTour();
    if (!tour) {
      return;
    }
    const since = this.startedSince();
    const reward = this.learning.quizReward(tour.sessionId, tour.id, since);
    if (reward.completed || reward.skipped) {
      this.showResult();
      return;
    }
    if (reward.answered > 0) {
      this.close();
      return;
    }
    await this.learning.skipQuiz(tour.sessionId, tour.id, since);
    this.showResult();
  }

  showResult(): void {
    this.result = true;
    this.host.onChange(true);
  }

  async confirmLeave(): Promise<boolean> {
    const tour = this.activeTour();
    if (!tour) {
      return false;
    }
    const since = this.startedSince();
    const reward = this.learning.quizReward(tour.sessionId, tour.id, since);
    if (reward.completed || reward.skipped) {
      return false;
    }
    const recorded = await this.learning.skipQuiz(tour.sessionId, tour.id, since);
    if (!recorded) {
      return false;
    }
    this.host.onChange(false);
    return true;
  }

  private get learning(): LearningStore {
    return this.host.learning;
  }

  private quizEnabled(settings: QuizSettings): boolean {
    if (!settings.enabled) {
      return false;
    }
    return !this.active;
  }

  private acceptSeed(seeded: RecallItem[] | undefined, tour: Tour): seeded is RecallItem[] {
    if (!seeded) {
      return false;
    }
    return this.tour === tour;
  }

  private applyPlan(plan: QuizPlan, seeded: RecallItem[]): void {
    const byId = buildItemMap(seeded);
    this.recallItems = mapPlanItems(plan.recall, byId);
    this.activities = plan.activities;
    this.activityItems = mapPlanItems(plan.activityItems, byId);
    const ids = this.recallItems.map((item) => item.id);
    const earlyIds = ids.filter((id) => this.checked.has(id));
    this.early = new Set(earlyIds);
  }

  private hasVisibleState(): boolean {
    if (!this.active) {
      return false;
    }
    if (this.recallItems.length > 0) {
      return true;
    }
    return this.activities.length > 0;
  }

  private resolveItem(item: RecallItem): RecallItem {
    return this.learning.get(item.id) ?? item;
  }

  private sessionFor(tour: Tour | undefined, item: RecallItem): string {
    if (tour) {
      return tour.sessionId;
    }
    const grader = this.host.graderSession();
    if (grader !== undefined) {
      return grader;
    }
    return item.sessionId;
  }

  private recordAttempt(id: string, response: string, session: string): number {
    const attempt = (this.attempts.get(id) ?? 0) + 1;
    this.attempts.set(id, attempt);
    this.responses.set(id, response);
    this.graders.set(id, session);
    return attempt;
  }

  private markMissingCheck(id: string): void {
    this.feedback.set(id, {
      pending: false,
      verdict: 'retry',
      text: MISSING_CODE_TEXT,
    });
    this.host.onChange(false);
  }

  private beginCheck(id: string): void {
    this.feedback.set(id, { pending: true });
    this.arm(id, () => {
      this.feedback.set(id, { pending: false, stale: true, text: STALE_CHECK_TEXT });
    });
  }

  private askedFor(own: Tour | undefined, stepIndex: number | undefined): string[] {
    if (!own) {
      return [];
    }
    const exchanges = this.host.exchanges();
    return questionsForStep(own, exchanges, stepIndex);
  }

  private clearPendingFeedback(id: string): void {
    const entry = this.feedback.get(id);
    if (entry?.pending) {
      this.feedback.set(id, { ...entry, pending: false });
    }
  }

  private async onActivityAnswer(
    sessionId: string,
    answer: Answer,
    activity: NonNullable<Answer['activity']>,
  ): Promise<boolean> {
    const id = activity.id;
    const found = this.find(id);
    const grader = this.graderFor(id);
    if (!found || grader !== sessionId) {
      return true;
    }
    const verdict = resolveVerdict(activity.verdict);
    this.disarm(id);
    this.feedback.set(id, { pending: false, text: answer.text, verdict });
    if (verdict === 'correct') {
      await this.recordActivityCorrect(id, found.item, answer);
    }
    await this.completeTour();
    this.host.onChange(false);
    return true;
  }

  private async recordActivityCorrect(id: string, item: RecallItem, answer: Answer): Promise<void> {
    const attempt = this.attempts.get(id) ?? 1;
    const rating = attemptRating(attempt);
    const response = this.responses.get(id) ?? answer.text;
    await this.ensureSeeded(item);
    const now = this.now();
    await this.learning.record(id, response, rating, now);
    this.checked.add(id);
  }

  private onCoachAnswer(sessionId: string, answer: Answer): boolean {
    if (!this.coachMatches(sessionId, answer.at)) {
      return false;
    }
    this.coach = { pending: false, text: answer.text };
    this.coachAt = undefined;
    this.disarm(COACH_TIMER);
    this.host.onChange(false);
    return true;
  }

  private graderFor(id: string): string | undefined {
    const grader = this.graders.get(id);
    if (grader !== undefined) {
      return grader;
    }
    if (!this.tour) {
      return undefined;
    }
    return this.tour.sessionId;
  }

  private isCoachPending(): boolean {
    const coach = this.coach;
    if (!coach) {
      return false;
    }
    return coach.pending;
  }

  private coachMatches(sessionId: string, at: number): boolean {
    if (!this.active) {
      return false;
    }
    if (!this.isCoachPending()) {
      return false;
    }
    if (sessionId !== this.coachSession) {
      return false;
    }
    const coachAt = this.coachAt ?? 0;
    return at >= coachAt;
  }

  private coachSessionFor(tour: Tour | undefined): string | undefined {
    if (tour) {
      return tour.sessionId;
    }
    return this.host.graderSession();
  }

  private shouldRequestCoach(feedback: RecallFeedbackItem[]): boolean {
    if (feedback.length === 0) {
      return false;
    }
    return !this.coach?.pending;
  }

  private askedQuestions(): string[] {
    const exchanges = this.host.exchanges();
    const questions = exchanges.map((exchange) => exchange.question);
    const nonEmpty = questions.filter((question) => isNonEmptyQuestion(question));
    return nonEmpty.slice(-MAX_ASKED);
  }

  private activeTour(): Tour | undefined {
    const tour = this.tour;
    if (!tour) {
      return undefined;
    }
    if (!this.active) {
      return undefined;
    }
    return tour;
  }

  private startedSince(): number {
    if (this.startedAt !== undefined) {
      return this.startedAt;
    }
    return this.now();
  }

  private signals(tour: Tour): QuizSignals {
    const exchanges = this.host.exchanges();
    const asked = askedSteps(tour, exchanges);
    const attemptKeys = this.attempts.keys();
    const answered = new Set(attemptKeys);
    return { asked, answered };
  }

  private view(item: RecallItem, extra: Extra): RecallView {
    const current = this.learning.get(item.id) ?? item;
    const base = recallView(current);
    const feedback = this.feedback.get(item.id);
    const checked = this.checked.has(item.id);
    const fallback = feedback?.reward ?? base.reward;
    let reward: RecallView['reward'] = undefined;
    if (checked) {
      reward = fallback;
    }
    return {
      ...base,
      tries: this.attempts.get(item.id),
      reward,
      feedback,
      checked,
      ...extra,
    };
  }

  private find(id: string): Found | undefined {
    const recall = this.recallItems.find((item) => item.id === id);
    if (recall) {
      return { item: recall };
    }
    const activityFound = this.findActivity(id);
    if (activityFound) {
      return activityFound;
    }
    return this.findQuick(id);
  }

  private findActivity(id: string): Found | undefined {
    const tour = this.tour;
    if (!tour) {
      return undefined;
    }
    const activity = this.activities.find((candidate) => activityId(tour.sessionId, tour.id, candidate.id) === id);
    if (!activity) {
      return undefined;
    }
    const activityItem = this.activityItems.find((item) => item.id === id);
    if (!activityItem) {
      return undefined;
    }
    return { item: activityItem, activity };
  }

  private findQuick(id: string): Found | undefined {
    const quick = this.quickItems?.find((item) => item.id === id);
    if (!quick) {
      return undefined;
    }
    return { item: quick };
  }

  private async ensureSeeded(item: RecallItem): Promise<void> {
    if (this.learning.get(item.id)) {
      return;
    }
    const now = this.now();
    const seeded = this.learning.seedItems([item], now);
    await seeded.catch(() => undefined);
  }

  private async completeTour(): Promise<void> {
    const tour = this.tour;
    if (!tour || !this.active) {
      return;
    }
    const ids = [...this.recallItems, ...this.activityItems].map((item) => item.id);
    const completed = this.learning.completeQuiz(tour.sessionId, tour.id, ids);
    await completed.catch(() => false);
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
