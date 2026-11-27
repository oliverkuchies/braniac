import * as fs from 'fs/promises';
import * as vscode from 'vscode';
import { Answer, Tour, readJson, sessionFile } from './bridge';
import { SESSIONS_ROOT } from './braniacPaths';

const POLL_MS = 750;
const FRESH_TOUR_MS = 10 * 60 * 1000;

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
        await this.check<Tour>(sessionFile(sessionId, 'tour.json'), (tour) => {
          this.onTourFile();
          if (Array.isArray(tour.steps) && Date.now() - tour.createdAt < FRESH_TOUR_MS) {
            this.onTour({ ...tour, sessionId });
          }
        });
        await this.check<Answer>(sessionFile(sessionId, 'answer.json'), (answer) => {
          if (typeof answer.text === 'string' && answer.at >= this.startedAt) {
            this.onAnswer(sessionId, answer);
          }
        });
      }
    } finally {
      this.isPolling = false;
    }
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
