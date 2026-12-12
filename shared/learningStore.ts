import * as fs from 'fs/promises';
import * as path from 'path';
import type { RecallRating, StepCheckState, Tour } from './protocol';
import {
  normalizeLearning,
  recallItemsFor,
  stepCheckKey,
  type LearningFile,
  type RecallItem,
  type StepCheck,
} from './recall';
import {
  REWARD_POINTS,
  pointsService,
  type PointsView,
  type QuizRewardView,
  type RewardEvent,
} from './pointsService';

const POLL_MS = 2000;

export class LearningStore {
  private items = new Map<string, RecallItem>();
  private checks = new Map<string, StepCheck>();
  private rewards = new Map<string, RewardEvent>();
  private mtime: number | undefined;
  private isLoaded = false;
  private reading: Promise<void> | undefined;
  private writing: Promise<void> = Promise.resolve();
  private readonly timer: ReturnType<typeof setInterval>;

  constructor(
    private readonly file: string,
    private readonly onChange: () => void,
  ) {
    this.timer = setInterval(() => void this.load(), POLL_MS);
    void this.load();
  }

  dispose(): void {
    clearInterval(this.timer);
  }

  all(): RecallItem[] {
    return [...this.items.values()];
  }

  get(id: string): RecallItem | undefined {
    return this.items.get(id);
  }

  forTour(sessionId: string, tourId: string): RecallItem[] {
    return this.all().filter((item) => item.sessionId === sessionId && item.tourId === tourId);
  }

  stepCheck(sessionId: string, tourId: string, step: number): StepCheckState | undefined {
    return this.checks.get(stepCheckKey(sessionId, tourId, step))?.state;
  }

  checksForTour(sessionId: string, tourId: string): Map<number, StepCheckState> {
    const checks = new Map<number, StepCheckState>();
    for (const check of this.checks.values()) {
      if (check.sessionId === sessionId && check.tourId === tourId) {
        checks.set(check.step, check.state);
      }
    }
    return checks;
  }

  quizReward(sessionId: string, tourId: string, since = 0): QuizRewardView {
    const items = this.forTour(sessionId, tourId);
    const tourEvents = [...this.rewards.values()].filter(
      (event) => event.sessionId === sessionId && event.tourId === tourId,
    );
    return pointsService.quizSummary(items, tourEvents, [...this.rewards.values()], since);
  }

  points(now = Date.now()): PointsView {
    return pointsService.summary([...this.rewards.values()], now, this.all());
  }

  async markAttempted(id: string, now = Date.now()): Promise<void> {
    await this.load();
    const item = this.items.get(id);
    if (!item) {
      return;
    }
    item.attemptedAt = now;
    await this.save();
  }

  async completeQuiz(
    sessionId: string,
    tourId: string,
    ids?: string[],
    now = Date.now(),
  ): Promise<boolean> {
    await this.load();
    const scope = ids ? new Set(ids) : undefined;
    const items = this.forTour(sessionId, tourId).filter(
      (item) => scope === undefined || scope.has(item.id),
    );
    if (items.length === 0 || items.some((item) => item.attemptedAt === undefined)) {
      return false;
    }
    let changed = false;
    for (const [id, event] of this.rewards) {
      if (
        event.kind === 'skip' &&
        event.sessionId === sessionId &&
        event.tourId === tourId &&
        this.rewards.delete(id)
      ) {
        changed = true;
      }
    }
    const completed = pointsService.quizCompleteKey(sessionId, tourId);
    if (!this.rewards.has(completed)) {
      this.rewards.set(completed, {
        id: completed,
        kind: 'quiz-complete',
        value: REWARD_POINTS.quizComplete,
        at: now,
        sessionId,
        tourId,
      });
      changed = true;
    }
    if (items.every((item) => item.lastRating === 'got-it')) {
      const clean = pointsService.badgeKey('clean-sweep', `${sessionId}:${tourId}`);
      if (!this.rewards.has(clean)) {
        this.rewards.set(clean, {
          id: clean,
          kind: 'badge',
          value: REWARD_POINTS.cleanSweep,
          at: now,
          sessionId,
          tourId,
          badge: 'clean-sweep',
        });
        changed = true;
      }
    }
    if (changed) {
      await this.save();
    }
    return changed;
  }

  async skipQuiz(
    sessionId: string,
    tourId: string,
    since: number,
    now = Date.now(),
  ): Promise<boolean> {
    await this.load();
    const items = this.forTour(sessionId, tourId);
    if (
      items.length === 0 ||
      this.rewards.has(pointsService.quizCompleteKey(sessionId, tourId)) ||
      items.some((item) => item.attemptedAt !== undefined && item.attemptedAt >= since)
    ) {
      return false;
    }
    const key = pointsService.skipKey(sessionId, tourId, since);
    if (this.rewards.has(key)) {
      return false;
    }
    this.rewards.set(key, {
      id: key,
      kind: 'skip',
      value: REWARD_POINTS.skip,
      at: now,
      sessionId,
      tourId,
    });
    await this.save();
    return true;
  }

  async setStepCheck(
    sessionId: string,
    tourId: string,
    step: number,
    state: StepCheckState,
    now = Date.now(),
  ): Promise<void> {
    await this.load();
    this.checks.set(stepCheckKey(sessionId, tourId, step), { sessionId, tourId, step, state, at: now });
    await this.save();
  }

  async seedTour(tour: Tour, now = Date.now(), limit?: number): Promise<RecallItem[]> {
    return this.seedItems(recallItemsFor(tour, now).slice(0, limit), now);
  }

  async seedItems(items: RecallItem[], now = Date.now()): Promise<RecallItem[]> {
    await this.load();
    let changed = false;
    for (const item of items) {
      const existing = this.items.get(item.id);
      if (existing) {
        existing.tourTitle = item.tourTitle;
        existing.kind = item.kind;
        existing.question = item.question;
        existing.answer = item.answer;
        existing.hint = item.hint;
        existing.concept = item.concept;
        existing.why = item.why;
        existing.step = item.step;
        existing.file = item.file;
        existing.line = item.line;
        existing.endLine = item.endLine;
        existing.code = item.code;
        changed = true;
      } else {
        this.items.set(item.id, { ...item });
        changed = true;
      }
    }
    if (changed) {
      await this.save();
    }
    return items.map((item) => this.items.get(item.id) ?? item);
  }

  async record(
    id: string,
    answer: string,
    rating: RecallRating,
    now = Date.now(),
  ): Promise<RecallItem | undefined> {
    await this.load();
    const item = this.items.get(id);
    if (!item) {
      return undefined;
    }
    item.attempts += 1;
    item.attemptedAt = now;
    item.lastAnswer = answer.trim() || undefined;
    item.lastRating = rating;
    item.lastReviewedAt = now;
    this.awardAnswer(item, rating, now);
    await this.save();
    return item;
  }

  private awardAnswer(item: RecallItem, rating: RecallRating, now: number): void {
    const key = pointsService.answerKey(item.id);
    const existing = this.rewards.get(key);
    const correct = pointsService.isCorrectRating(rating);
    if (!existing) {
      this.rewards.set(key, {
        id: key,
        kind: 'answer',
        value: pointsService.pointsForRating(rating),
        at: now,
        sessionId: item.sessionId,
        tourId: item.tourId,
        itemId: item.id,
      });
      if (correct) {
        this.awardFirstLight(item, now);
      }
      return;
    }
    if (correct && existing.value <= 0) {
      existing.value = pointsService.pointsForRating(rating);
      existing.at = now;
      existing.recovered = true;
      this.awardFirstLight(item, now);
      this.awardRecovery(item, now);
    }
  }

  private awardRecovery(item: RecallItem, now: number): void {
    const recovery = pointsService.badgeKey('recovery', `${item.sessionId}:${item.tourId}:${item.id}`);
    if (!this.rewards.has(recovery)) {
      this.rewards.set(recovery, {
        id: recovery,
        kind: 'badge',
        value: 0,
        at: now,
        sessionId: item.sessionId,
        tourId: item.tourId,
        itemId: item.id,
        badge: 'recovery',
      });
    }
  }

  private awardFirstLight(item: RecallItem, now: number): void {
    const key = pointsService.badgeKey('first-light');
    if (this.rewards.has(key)) {
      return;
    }
    this.rewards.set(key, {
      id: key,
      kind: 'badge',
      value: 0,
      at: now,
      sessionId: item.sessionId,
      tourId: item.tourId,
      itemId: item.id,
      badge: 'first-light',
    });
  }

  private load(): Promise<void> {
    if (this.reading) {
      return this.reading;
    }
    this.reading = this.read().finally(() => {
      this.reading = undefined;
    });
    return this.reading;
  }

  private async read(): Promise<void> {
    let mtime: number | undefined;
    try {
      mtime = (await fs.stat(this.file)).mtimeMs;
    } catch {
      mtime = undefined;
    }
    if (this.isLoaded && mtime === this.mtime) {
      return;
    }
    this.mtime = mtime;
    if (mtime === undefined) {
      this.items = new Map();
      this.checks = new Map();
      this.rewards = new Map();
    } else {
      const raw = await fs.readFile(this.file, 'utf8').then(
        (text) => JSON.parse(text) as unknown,
        () => undefined,
      );
      const learning: LearningFile = normalizeLearning(raw);
      this.items = new Map(Object.entries(learning.items));
      this.checks = new Map(Object.entries(learning.checks));
      this.rewards = new Map(Object.entries(learning.rewards));
    }
    this.isLoaded = true;
    this.onChange();
  }

  private save(): Promise<void> {
    this.writing = this.writing.then(() => this.write()).catch(() => undefined);
    return this.writing;
  }

  private async write(): Promise<void> {
    const learning: LearningFile = {
      version: 2,
      items: Object.fromEntries(this.items),
      checks: Object.fromEntries(this.checks),
      rewards: Object.fromEntries(this.rewards),
    };
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const temp = `${this.file}.${process.pid}.tmp`;
    await fs.writeFile(temp, JSON.stringify(learning));
    await fs.rename(temp, this.file);
    try {
      this.mtime = (await fs.stat(this.file)).mtimeMs;
    } catch {
      this.mtime = undefined;
    }
  }
}
