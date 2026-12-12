import * as fs from 'fs/promises';
import * as path from 'path';

import { pointsService, type PointsView, type QuizRewardView, REWARD_POINTS, type RewardEvent } from './pointsService';
import type { RecallRating, StepCheckState, Tour } from './protocol';
import {
  type LearningFile,
  normalizeLearning,
  type RecallItem,
  recallItemsFor,
  type StepCheck,
  stepCheckKey,
} from './recall';

const POLL_MS = 2000;
const CLEAN_SWEEP_BADGE = 'clean-sweep';
const FIRST_LIGHT_BADGE = 'first-light';
const RECOVERY_BADGE = 'recovery';

type QuizScope = {
  sessionId: string;
  tourId: string;
};

type CleanSweepInput = QuizScope & {
  items: RecallItem[];
  now: number;
};

function resolveTimestamp(value: number | undefined): number {
  if (value === undefined) {
    return Date.now();
  }
  return value;
}

function isSkippedEvent(event: RewardEvent, sessionId: string, tourId: string): boolean {
  if (event.kind !== 'skip') {
    return false;
  }
  if (event.sessionId !== sessionId) {
    return false;
  }
  return event.tourId === tourId;
}

function isAttemptedSince(item: RecallItem, since: number): boolean {
  if (item.attemptedAt === undefined) {
    return false;
  }
  return item.attemptedAt >= since;
}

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
    const values = this.items.values();
    return Array.from(values);
  }

  get(id: string): RecallItem | undefined {
    return this.items.get(id);
  }

  forTour(sessionId: string, tourId: string): RecallItem[] {
    return this.all().filter((item) => item.sessionId === sessionId && item.tourId === tourId);
  }

  stepCheck(sessionId: string, tourId: string, step: number): StepCheckState | undefined {
    const key = stepCheckKey(sessionId, tourId, step);
    return this.checks.get(key)?.state;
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
    const rewardValues = this.rewards.values();
    const allRewards = Array.from(rewardValues);
    const tourEvents = allRewards.filter((event) => event.sessionId === sessionId && event.tourId === tourId);
    return pointsService.quizSummary(items, tourEvents, allRewards, since);
  }

  points(now = Date.now()): PointsView {
    const rewardValues = this.rewards.values();
    const allRewards = Array.from(rewardValues);
    const allItems = this.all();
    return pointsService.summary(allRewards, now, allItems);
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

  async completeQuiz(sessionId: string, tourId: string, ...rest: [ids?: string[], now?: number]): Promise<boolean> {
    const ids = rest[0];
    const now = resolveTimestamp(rest[1]);
    await this.load();
    const items = this.quizItems(sessionId, tourId, ids);
    if (this.hasUnattempted(items)) {
      return false;
    }
    const removed = this.removeSkipped(sessionId, tourId);
    const completed = this.recordQuizComplete(sessionId, tourId, now);
    const clean = this.recordCleanSweep({ items, sessionId, tourId, now });
    const outcomes = [removed, completed, clean];
    const changed = outcomes.some(Boolean);
    if (changed) {
      await this.save();
    }
    return changed;
  }

  async skipQuiz(sessionId: string, tourId: string, ...rest: [since: number, now?: number]): Promise<boolean> {
    const since = rest[0];
    const now = resolveTimestamp(rest[1]);
    await this.load();
    const items = this.forTour(sessionId, tourId);
    if (items.length === 0) {
      return false;
    }
    if (this.hasAttemptedSince(items, since)) {
      return false;
    }
    if (this.alreadySkipped(sessionId, tourId, since)) {
      return false;
    }
    const key = pointsService.skipKey(sessionId, tourId, since);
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
    ...rest: [step: number, state: StepCheckState, now?: number]
  ): Promise<void> {
    const [step, state, now = Date.now()] = rest;
    await this.load();
    const key = stepCheckKey(sessionId, tourId, step);
    this.checks.set(key, { sessionId, tourId, step, state, at: now });
    await this.save();
  }

  async seedTour(tour: Tour, now = Date.now(), limit?: number): Promise<RecallItem[]> {
    const items = recallItemsFor(tour, now).slice(0, limit);
    return this.seedItems(items, now);
  }

  async seedItems(items: RecallItem[], _now = Date.now()): Promise<RecallItem[]> {
    await this.load();
    let changed = false;
    for (const item of items) {
      const existing = this.items.get(item.id);
      if (existing) {
        this.updateSeedItem(existing, item);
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
    ...rest: [answer: string, rating: RecallRating, now?: number]
  ): Promise<RecallItem | undefined> {
    const answer = rest[0];
    const rating = rest[1];
    const now = resolveTimestamp(rest[2]);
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

  private updateSeedItem(existing: RecallItem, item: RecallItem): void {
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
  }

  private quizItems(sessionId: string, tourId: string, ids: string[] | undefined): RecallItem[] {
    const items = this.forTour(sessionId, tourId);
    if (ids === undefined) {
      return items;
    }
    const scope = new Set(ids);
    return items.filter((item) => scope.has(item.id));
  }

  private hasUnattempted(items: RecallItem[]): boolean {
    if (items.length === 0) {
      return true;
    }
    return items.some((item) => item.attemptedAt === undefined);
  }

  private removeSkipped(sessionId: string, tourId: string): boolean {
    let changed = false;
    for (const [id, event] of this.rewards) {
      if (!isSkippedEvent(event, sessionId, tourId)) {
        continue;
      }
      if (this.rewards.delete(id)) {
        changed = true;
      }
    }
    return changed;
  }

  private recordQuizComplete(sessionId: string, tourId: string, now: number): boolean {
    const completed = pointsService.quizCompleteKey(sessionId, tourId);
    if (this.rewards.has(completed)) {
      return false;
    }
    this.rewards.set(completed, {
      id: completed,
      kind: 'quiz-complete',
      value: REWARD_POINTS.quizComplete,
      at: now,
      sessionId,
      tourId,
    });
    return true;
  }

  private recordCleanSweep({ items, sessionId, tourId, now }: CleanSweepInput): boolean {
    if (!items.every((item) => item.lastRating === 'got-it')) {
      return false;
    }
    const suffix = `${sessionId}:${tourId}`;
    const clean = pointsService.badgeKey(CLEAN_SWEEP_BADGE, suffix);
    if (this.rewards.has(clean)) {
      return false;
    }
    this.rewards.set(clean, {
      id: clean,
      kind: 'badge',
      value: REWARD_POINTS.cleanSweep,
      at: now,
      sessionId,
      tourId,
      badge: CLEAN_SWEEP_BADGE,
    });
    return true;
  }

  private hasAttemptedSince(items: RecallItem[], since: number): boolean {
    return items.some((item) => isAttemptedSince(item, since));
  }

  private alreadySkipped(sessionId: string, tourId: string, since: number): boolean {
    const completedKey = pointsService.quizCompleteKey(sessionId, tourId);
    if (this.rewards.has(completedKey)) {
      return true;
    }
    const key = pointsService.skipKey(sessionId, tourId, since);
    return this.rewards.has(key);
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
    const suffix = `${item.sessionId}:${item.tourId}:${item.id}`;
    const recovery = pointsService.badgeKey(RECOVERY_BADGE, suffix);
    if (this.rewards.has(recovery)) {
      return;
    }
    this.rewards.set(recovery, {
      id: recovery,
      kind: 'badge',
      value: 0,
      at: now,
      sessionId: item.sessionId,
      tourId: item.tourId,
      itemId: item.id,
      badge: RECOVERY_BADGE,
    });
  }

  private awardFirstLight(item: RecallItem, now: number): void {
    const key = pointsService.badgeKey(FIRST_LIGHT_BADGE);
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
      badge: FIRST_LIGHT_BADGE,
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
      const stats = await fs.stat(this.file);
      mtime = stats.mtimeMs;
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
      const itemEntries = Object.entries(learning.items);
      const checkEntries = Object.entries(learning.checks);
      const rewardEntries = Object.entries(learning.rewards);
      this.items = new Map(itemEntries);
      this.checks = new Map(checkEntries);
      this.rewards = new Map(rewardEntries);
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
    const dir = path.dirname(this.file);
    await fs.mkdir(dir, { recursive: true });
    const temp = `${this.file}.${process.pid}.tmp`;
    const serialized = JSON.stringify(learning);
    await fs.writeFile(temp, serialized);
    await fs.rename(temp, this.file);
    try {
      const stats = await fs.stat(this.file);
      this.mtime = stats.mtimeMs;
    } catch {
      this.mtime = undefined;
    }
  }
}
