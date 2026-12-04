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

const POLL_MS = 2000;

export class LearningStore {
  private items = new Map<string, RecallItem>();
  private checks = new Map<string, StepCheck>();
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
    return this.seedItems(recallItemsFor(tour, now).slice(0, limit));
  }

  async seedItems(items: RecallItem[]): Promise<RecallItem[]> {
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
        existing.step = item.step;
        existing.file = item.file;
        existing.line = item.line;
        existing.endLine = item.endLine;
        existing.code = item.code;
        changed = true;
      } else {
        this.items.set(item.id, item);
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
    item.lastAnswer = answer.trim() || undefined;
    item.lastRating = rating;
    item.lastReviewedAt = now;
    await this.save();
    return item;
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
    } else {
      const raw = await fs.readFile(this.file, 'utf8').then(
        (text) => JSON.parse(text) as unknown,
        () => undefined,
      );
      const learning: LearningFile = normalizeLearning(raw);
      this.items = new Map(Object.entries(learning.items));
      this.checks = new Map(Object.entries(learning.checks));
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
      version: 1,
      items: Object.fromEntries(this.items),
      checks: Object.fromEntries(this.checks),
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
