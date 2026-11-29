import * as fs from 'fs/promises';
import * as path from 'path';
import { isSafeId, readJson } from './bridge';
import { SESSIONS_ROOT } from './paths';
import { shortTitle } from '../shared/historyTypes';
import type { HistorySession, HistoryTour } from '../shared/historyTypes';
import type { SavedExchange, SessionMeta, Tour } from '../shared/protocol';

export type { HistorySession, HistoryTour };

type CachedTour = { mtime: number; tour: Tour | undefined };

function isValidTour(value: Tour | undefined): value is Tour {
  return (
    value !== undefined &&
    typeof value.id === 'string' &&
    typeof value.createdAt === 'number' &&
    Array.isArray(value.steps) &&
    value.steps.length > 0
  );
}

export function isInWorkspace(file: string, folders: string[], isFolderAllowed = false): boolean {
  if (folders.length === 0) {
    return true;
  }
  return folders.some((folder) => {
    const relative = path.relative(folder, file);
    if (relative === '') {
      return isFolderAllowed;
    }
    return !relative.startsWith('..') && !path.isAbsolute(relative);
  });
}

function hasFilesInProject(tour: Tour, folders: string[]): boolean {
  return tour.steps.some((step) => typeof step?.file === 'string' && isInWorkspace(step.file, folders));
}

function folderLabel(cwd: string, folders: string[]): string {
  for (const folder of folders) {
    const relative = path.relative(folder, cwd);
    if (relative === '') {
      return path.basename(folder);
    }
    if (!relative.startsWith('..') && !path.isAbsolute(relative)) {
      const label = relative.split(path.sep).join('/');
      return folders.length > 1 ? `${path.basename(folder)}/${label}` : label;
    }
  }
  return cwd.split(/[\\/]/).filter(Boolean).slice(-2).join('/');
}

function cwdOf(tour: Tour, meta: SessionMeta | undefined): string | undefined {
  const cwd = typeof tour.cwd === 'string' && tour.cwd.trim() !== '' ? tour.cwd : meta?.cwd;
  return cwd && cwd.trim() !== '' ? cwd : undefined;
}

export class HistoryStore {
  private readonly cache = new Map<string, CachedTour>();
  private list: HistorySession[] = [];
  private running: Promise<void> | undefined;
  private isQueued = false;

  constructor(
    private readonly folders: string[],
    private readonly sessionsRoot = SESSIONS_ROOT,
  ) {}

  get sessions(): HistorySession[] {
    return this.list;
  }

  async refresh(): Promise<void> {
    if (this.running) {
      this.isQueued = true;
      return this.running;
    }
    this.running = this.load()
      .then((sessions) => {
        this.list = sessions;
      })
      .catch(() => undefined)
      .finally(() => {
        this.running = undefined;
        if (this.isQueued) {
          this.isQueued = false;
          void this.refresh();
        }
      });
    return this.running;
  }

  async open(sessionId: string, tourId: string): Promise<{ tour: Tour; exchanges: SavedExchange[] } | undefined> {
    const known = this.list.some(
      (session) => session.sessionId === sessionId && session.tours.some((tour) => tour.id === tourId),
    );
    if (!known) {
      return undefined;
    }
    const tour = (await this.toursOf(sessionId)).find((candidate) => candidate.id === tourId);
    if (!tour) {
      return undefined;
    }
    return { tour: { ...tour, sessionId }, exchanges: await this.exchangesOf(sessionId, tourId) };
  }

  private async load(): Promise<HistorySession[]> {
    let sessionIds: string[];
    try {
      sessionIds = await fs.readdir(this.sessionsRoot);
    } catch {
      return [];
    }

    const sessions: HistorySession[] = [];
    for (const sessionId of sessionIds) {
      if (!isSafeId(sessionId)) {
        continue;
      }
      const tours = await this.toursOf(sessionId);
      if (tours.length === 0) {
        continue;
      }
      const meta = await readJson<SessionMeta>(path.join(this.sessionsRoot, sessionId, 'session.json'));
      const byCwd = new Map<string, Tour[]>();
      for (const tour of tours) {
        const cwd = cwdOf(tour, meta) ?? '';
        byCwd.set(cwd, [...(byCwd.get(cwd) ?? []), tour]);
      }
      for (const [cwd, group] of byCwd) {
        const entries = await Promise.all(group.map((tour) => this.toHistoryTour(sessionId, tour)));
        entries.sort((a, b) => b.createdAt - a.createdAt);
        sessions.push(this.toHistorySession(sessionId, cwd, group, entries, meta, byCwd.size === 1));
      }
    }
    return sessions.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  private async toHistoryTour(sessionId: string, tour: Tour): Promise<HistoryTour> {
    const exchanges = await this.exchangesOf(sessionId, tour.id);
    return {
      sessionId,
      id: tour.id,
      title: typeof tour.title === 'string' && tour.title.trim() !== '' ? tour.title : 'Code tour',
      createdAt: tour.createdAt,
      stepCount: tour.steps.length,
      sections: Array.isArray(tour.sections)
        ? tour.sections.map((section) => section?.title).filter((title): title is string => typeof title === 'string')
        : [],
      questionCount: exchanges.filter((exchange) => exchange.question).length,
    };
  }

  private toHistorySession(
    sessionId: string,
    cwd: string,
    group: Tour[],
    entries: HistoryTour[],
    meta: SessionMeta | undefined,
    isOnlyCwd: boolean,
  ): HistorySession {
    const oldest = entries[entries.length - 1].createdAt;
    return {
      key: cwd ? `${sessionId}:${cwd}` : sessionId,
      sessionId,
      cwd: cwd || undefined,
      folder: cwd ? folderLabel(cwd, this.folders) : undefined,
      isInProject: cwd ? isInWorkspace(cwd, this.folders, true) : group.some((tour) => hasFilesInProject(tour, this.folders)),
      title: (meta?.title && shortTitle(meta.title)) || entries[entries.length - 1].title,
      startedAt: isOnlyCwd ? Math.min(meta?.startedAt ?? oldest, oldest) : oldest,
      updatedAt: entries[0].createdAt,
      tours: entries,
    };
  }

  private async toursOf(sessionId: string): Promise<Tour[]> {
    const files = [path.join(this.sessionsRoot, sessionId, 'tour.json')];
    let names: string[] = [];
    try {
      names = await fs.readdir(path.join(this.sessionsRoot, sessionId, 'history'));
    } catch {
      names = [];
    }
    for (const name of names) {
      if (name.endsWith('.json') && !name.endsWith('.qa.json')) {
        files.push(path.join(this.sessionsRoot, sessionId, 'history', name));
      }
    }
    const byId = new Map<string, Tour>();
    for (const file of files) {
      const tour = await this.readTour(file);
      if (isValidTour(tour)) {
        byId.set(tour.id, tour);
      }
    }
    return [...byId.values()];
  }

  private async readTour(file: string): Promise<Tour | undefined> {
    let mtime: number;
    try {
      mtime = (await fs.stat(file)).mtimeMs;
    } catch {
      this.cache.delete(file);
      return undefined;
    }
    const cached = this.cache.get(file);
    if (cached && cached.mtime === mtime) {
      return cached.tour;
    }
    const tour = await readJson<Tour>(file);
    this.cache.set(file, { mtime, tour });
    return tour;
  }

  private async exchangesOf(sessionId: string, tourId: string): Promise<SavedExchange[]> {
    if (!isSafeId(tourId)) {
      return [];
    }
    const saved = await readJson<SavedExchange[]>(
      path.join(this.sessionsRoot, sessionId, 'history', `${tourId}.qa.json`),
    );
    return Array.isArray(saved)
      ? saved.filter((exchange) => exchange && typeof exchange.id === 'string' && (exchange.question || exchange.answer))
      : [];
  }
}
