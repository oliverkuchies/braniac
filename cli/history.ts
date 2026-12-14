import * as fs from 'fs/promises';
import * as path from 'path';

import type { HistorySession, HistoryTour } from '../shared/historyTypes';
import { shortTitle } from '../shared/historyTypes';
import type { SavedExchange, SessionMeta, Tour } from '../shared/protocol';
import { isSafeId, readJson } from './bridge';
import { SESSIONS_ROOT } from './paths';

export type { HistorySession, HistoryTour };

type CachedTour = { mtime: number; tour: Tour | undefined };
type OpenedTour = { tour: Tour; exchanges: SavedExchange[] };
type HistorySessionInput = {
  sessionId: string;
  cwd: string;
  group: Tour[];
  entries: HistoryTour[];
  meta: SessionMeta | undefined;
  isOnlyCwd: boolean;
};

const TOUR_FILE = 'tour.json';
const HISTORY_DIR = 'history';
const SESSION_FILE = 'session.json';
const QA_SUFFIX = '.qa.json';
const JSON_SUFFIX = '.json';
const DEFAULT_TITLE = 'Code tour';

function isValidTour(value: Tour | undefined): value is Tour {
  return (
    value !== undefined &&
    typeof value.id === 'string' &&
    typeof value.createdAt === 'number' &&
    Array.isArray(value.steps) &&
    value.steps.length > 0
  );
}

function isInside(relative: string): boolean {
  return !relative.startsWith('..') && !path.isAbsolute(relative);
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
    return isInside(relative);
  });
}

function hasFilesInProject(tour: Tour, folders: string[]): boolean {
  return tour.steps.some((step) => typeof step?.file === 'string' && isInWorkspace(step.file, folders));
}

function folderRelativeLabel(folder: string, relative: string, hasManyFolders: boolean): string {
  const label = relative.split(path.sep).join('/');
  if (hasManyFolders) {
    return `${path.basename(folder)}/${label}`;
  }
  return label;
}

function folderLabel(cwd: string, folders: string[]): string {
  for (const folder of folders) {
    const relative = path.relative(folder, cwd);
    if (relative === '') {
      return path.basename(folder);
    }
    if (isInside(relative)) {
      return folderRelativeLabel(folder, relative, folders.length > 1);
    }
  }
  return cwd.split(/[\\/]/).filter(Boolean).slice(-2).join('/');
}

function usableCwd(value: string | undefined): string | undefined {
  if (value && value.trim() !== '') {
    return value;
  }
  return undefined;
}

function cwdOf(tour: Tour, meta: SessionMeta | undefined): string | undefined {
  let cwd: string | undefined = meta?.cwd;
  if (typeof tour.cwd === 'string' && tour.cwd.trim() !== '') {
    cwd = tour.cwd;
  }
  return usableCwd(cwd);
}

function tourTitle(tour: Tour): string {
  if (typeof tour.title === 'string' && tour.title.trim() !== '') {
    return tour.title;
  }
  return DEFAULT_TITLE;
}

function tourSections(tour: Tour): string[] {
  if (!Array.isArray(tour.sections)) {
    return [];
  }
  const titles = tour.sections.map((section) => section?.title);
  return titles.filter((title): title is string => typeof title === 'string');
}

function sessionKey(sessionId: string, cwd: string): string {
  if (cwd) {
    return `${sessionId}:${cwd}`;
  }
  return sessionId;
}

function isInProject(cwd: string, group: Tour[], folders: string[]): boolean {
  if (cwd) {
    return isInWorkspace(cwd, folders, true);
  }
  return group.some((tour) => hasFilesInProject(tour, folders));
}

function sessionTitle(meta: SessionMeta | undefined, entries: HistoryTour[]): string {
  if (meta?.title) {
    const shortened = shortTitle(meta.title);
    if (shortened) {
      return shortened;
    }
  }
  const last = entries[entries.length - 1];
  return last.title;
}

function sessionStartedAt(isOnlyCwd: boolean, meta: SessionMeta | undefined, oldest: number): number {
  if (!isOnlyCwd) {
    return oldest;
  }
  const started = meta?.startedAt ?? oldest;
  return Math.min(started, oldest);
}

function isTourFile(name: string): boolean {
  return name.endsWith(JSON_SUFFIX) && !name.endsWith(QA_SUFFIX);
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

  async open(sessionId: string, tourId: string): Promise<OpenedTour | undefined> {
    const known = this.list.some(
      (session) => session.sessionId === sessionId && session.tours.some((tour) => tour.id === tourId),
    );
    if (!known) {
      return undefined;
    }
    const tours = await this.toursOf(sessionId);
    const tour = tours.find((candidate) => candidate.id === tourId);
    if (!tour) {
      return undefined;
    }
    const exchanges = await this.exchangesOf(sessionId, tourId);
    return { tour: { ...tour, sessionId }, exchanges };
  }

  private async readSessionIds(): Promise<string[]> {
    try {
      return await fs.readdir(this.sessionsRoot);
    } catch {
      return [];
    }
  }

  private async load(): Promise<HistorySession[]> {
    const sessionIds = await this.readSessionIds();
    const sessions: HistorySession[] = [];
    for (const sessionId of sessionIds) {
      if (!isSafeId(sessionId)) {
        continue;
      }
      const found = await this.sessionsFor(sessionId);
      sessions.push(...found);
    }
    return sessions.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  private groupByCwd(tours: Tour[], meta: SessionMeta | undefined): Map<string, Tour[]> {
    const byCwd = new Map<string, Tour[]>();
    for (const tour of tours) {
      const cwd = cwdOf(tour, meta) ?? '';
      const group = byCwd.get(cwd) ?? [];
      byCwd.set(cwd, [...group, tour]);
    }
    return byCwd;
  }

  private async sessionsFor(sessionId: string): Promise<HistorySession[]> {
    const tours = await this.toursOf(sessionId);
    if (tours.length === 0) {
      return [];
    }
    const metaFile = path.join(this.sessionsRoot, sessionId, SESSION_FILE);
    const meta = await readJson<SessionMeta>(metaFile);
    const byCwd = this.groupByCwd(tours, meta);
    const sessions: HistorySession[] = [];
    for (const [cwd, group] of byCwd) {
      const pending = group.map((tour) => this.toHistoryTour(sessionId, tour));
      const entries = await Promise.all(pending);
      entries.sort((a, b) => b.createdAt - a.createdAt);
      const session = await this.toHistorySession({
        sessionId,
        cwd,
        group,
        entries,
        meta,
        isOnlyCwd: byCwd.size === 1,
      });
      sessions.push(session);
    }
    return sessions;
  }

  private async toHistoryTour(sessionId: string, tour: Tour): Promise<HistoryTour> {
    const exchanges = await this.exchangesOf(sessionId, tour.id);
    const title = tourTitle(tour);
    const sections = tourSections(tour);
    const questionCount = exchanges.filter((exchange) => exchange.question).length;
    return {
      sessionId,
      id: tour.id,
      title,
      createdAt: tour.createdAt,
      stepCount: tour.steps.length,
      sections,
      questionCount,
    };
  }

  private toHistorySession(input: HistorySessionInput): HistorySession {
    const { sessionId, cwd, group, entries, meta, isOnlyCwd } = input;
    const oldest = entries[entries.length - 1].createdAt;
    let folder: string | undefined;
    if (cwd) {
      folder = folderLabel(cwd, this.folders);
    }
    return {
      key: sessionKey(sessionId, cwd),
      sessionId,
      cwd: cwd || undefined,
      folder,
      isInProject: isInProject(cwd, group, this.folders),
      title: sessionTitle(meta, entries),
      startedAt: sessionStartedAt(isOnlyCwd, meta, oldest),
      updatedAt: entries[0].createdAt,
      tours: entries,
    };
  }

  private async historyNames(sessionId: string): Promise<string[]> {
    const historyDir = path.join(this.sessionsRoot, sessionId, HISTORY_DIR);
    try {
      return await fs.readdir(historyDir);
    } catch {
      return [];
    }
  }

  private async tourFiles(sessionId: string): Promise<string[]> {
    const base = path.join(this.sessionsRoot, sessionId, TOUR_FILE);
    const files = [base];
    const historyDir = path.join(this.sessionsRoot, sessionId, HISTORY_DIR);
    const names = await this.historyNames(sessionId);
    for (const name of names) {
      if (isTourFile(name)) {
        const file = path.join(historyDir, name);
        files.push(file);
      }
    }
    return files;
  }

  private async toursOf(sessionId: string): Promise<Tour[]> {
    const files = await this.tourFiles(sessionId);
    const byId = new Map<string, Tour>();
    for (const file of files) {
      const tour = await this.readTour(file);
      if (isValidTour(tour)) {
        byId.set(tour.id, tour);
      }
    }
    const values = byId.values();
    return [...values];
  }

  private async readTour(file: string): Promise<Tour | undefined> {
    let mtime: number;
    try {
      const stats = await fs.stat(file);
      mtime = stats.mtimeMs;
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
    const historyDir = path.join(this.sessionsRoot, sessionId, HISTORY_DIR);
    const file = path.join(historyDir, `${tourId}${QA_SUFFIX}`);
    const saved = await readJson<SavedExchange[]>(file);
    if (!Array.isArray(saved)) {
      return [];
    }
    return saved.filter(
      (exchange) => exchange && typeof exchange.id === 'string' && (exchange.question || exchange.answer),
    );
  }
}
