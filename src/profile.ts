import * as fs from 'fs/promises';
import * as vscode from 'vscode';

import { Profile, toProfile } from '../shared/topics';
import { PROFILE_FILE } from './braniacPaths';
import { readJson, writeJson } from './bridge';

export type { Goal, Level, Profile, TopicId } from '../shared/topics';
export { levelLabel, LEVELS, MAX_FOCUS_LENGTH, TOPICS, toProfile } from '../shared/topics';

const POLL_MS = 2000;

export class ProfileStore implements vscode.Disposable {
  private readonly emitter = new vscode.EventEmitter<void>();
  readonly onDidChange = this.emitter.event;
  private current: Profile | undefined;
  private mtime: number | undefined;
  private isLoaded = false;
  private readonly timer: ReturnType<typeof setInterval>;

  constructor() {
    this.timer = setInterval(() => void this.load(), POLL_MS);
    void this.load();
  }

  get profile(): Profile | undefined {
    return this.current;
  }

  get loaded(): boolean {
    return this.isLoaded;
  }

  dispose(): void {
    clearInterval(this.timer);
    this.emitter.dispose();
  }

  async save(raw: unknown): Promise<Profile | undefined> {
    const profile = toProfile({ ...(raw as object), updatedAt: Date.now() });
    if (!profile) {
      return undefined;
    }
    await writeJson(PROFILE_FILE, profile);
    await this.load();
    return profile;
  }

  async clear(): Promise<void> {
    await fs.rm(PROFILE_FILE, { force: true });
    await this.load();
  }

  private async load(): Promise<void> {
    let mtime: number | undefined;
    try {
      mtime = (await fs.stat(PROFILE_FILE)).mtimeMs;
    } catch {
      mtime = undefined;
    }
    if (this.isLoaded && mtime === this.mtime) {
      return;
    }
    this.mtime = mtime;
    this.current = await this.loadProfile(mtime);
    this.isLoaded = true;
    this.emitter.fire();
  }

  private async loadProfile(mtime: number | undefined): Promise<Profile | undefined> {
    if (mtime === undefined) {
      return undefined;
    }
    const raw = await readJson<unknown>(PROFILE_FILE);
    return toProfile(raw);
  }
}
