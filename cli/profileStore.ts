import * as fs from 'fs/promises';
import { readJson, writeJson } from './bridge';
import { PROFILE_FILE } from './paths';
import { toProfile } from '../shared/topics';
import type { Profile } from '../shared/topics';

export class ProfileStore {
  private current: Profile | undefined;
  private mtime: number | undefined;
  private isLoaded = false;

  get profile(): Profile | undefined {
    return this.current;
  }

  get loaded(): boolean {
    return this.isLoaded;
  }

  async load(): Promise<boolean> {
    let mtime: number | undefined;
    try {
      mtime = (await fs.stat(PROFILE_FILE)).mtimeMs;
    } catch {
      mtime = undefined;
    }
    if (this.isLoaded && mtime === this.mtime) {
      return false;
    }
    this.mtime = mtime;
    this.current = mtime === undefined ? undefined : toProfile(await readJson<unknown>(PROFILE_FILE));
    this.isLoaded = true;
    return true;
  }

  async save(raw: unknown): Promise<Profile | undefined> {
    const profile = toProfile({ ...(raw as object), updatedAt: Date.now() });
    if (!profile) {
      return undefined;
    }
    await writeJson(PROFILE_FILE, profile);
    this.isLoaded = false;
    await this.load();
    return profile;
  }
}
