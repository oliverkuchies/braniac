import * as fs from 'fs/promises';
import * as vscode from 'vscode';

import { isFreshTour } from '../shared/tourQueue';
import { SESSIONS_ROOT } from './braniacPaths';
import { Answer, readJson, sessionFile, Tour } from './bridge';

const POLL_MS = 750;

export class BridgeWatcher implements vscode.Disposable {
  private readonly seen = new Map<string, number>();
  private readonly startedAt = Date.now();
  private readonly timer: ReturnType<typeof setInterval>;
  private isPolling = false;

  constructor(
    private readonly onTour: (tour: Tour) => void,
    private readonly onAnswer: (sessionId: string, answer: Answer) => void,
    private readonly onTourFile: () => void = () => undefined,
  ) {
    this.timer = setInterval(() => void this.poll(), POLL_MS);
    void this.poll();
  }

  dispose(): void {
    clearInterval(this.timer);
  }

  private async poll(): Promise<void> {
    if (this.isPolling) {
      return;
    }
    this.isPolling = true;
    try {
      let sessions: string[];
      try {
        sessions = await fs.readdir(SESSIONS_ROOT);
      } catch {
        return;
      }
      for (const sessionId of sessions) {
        await this.checkSession(sessionId);
      }
    } finally {
      this.isPolling = false;
    }
  }

  private async checkSession(sessionId: string): Promise<void> {
    const tourFile = sessionFile(sessionId, 'tour.json');
    await this.check<Tour>(tourFile, (tour) => {
      this.onTourFile();
      if (Array.isArray(tour.steps) && isFreshTour(tour)) {
        this.onTour({ ...tour, sessionId });
      }
    });
    const answerFile = sessionFile(sessionId, 'answer.json');
    await this.check<Answer>(answerFile, (answer) => {
      if (typeof answer.text === 'string' && answer.at >= this.startedAt) {
        this.onAnswer(sessionId, answer);
      }
    });
  }

  private async check<T>(file: string, handle: (value: T) => void): Promise<void> {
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
    handle(value);
  }
}
