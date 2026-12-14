import * as fs from 'fs/promises';
import * as path from 'path';
import * as vscode from 'vscode';

import type { HistorySession, HistoryTour } from '../shared/historyTypes';
import { shortTitle } from '../shared/historyTypes';
import { SESSIONS_ROOT } from './braniacPaths';
import {
  historyFile,
  isInWorkspace,
  isSafeId,
  readJson,
  SavedExchange,
  sessionFile,
  SessionMeta,
  Tour,
} from './bridge';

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

const REFRESH_DEBOUNCE_MS = 250;

function isValidTour(value: Tour | undefined): value is Tour {
  return (
    value !== undefined &&
    typeof value.id === 'string' &&
    typeof value.createdAt === 'number' &&
    Array.isArray(value.steps) &&
    value.steps.length > 0
  );
}

function hasFilesInProject(tour: Tour): boolean {
  return tour.steps.some((step) => typeof step?.file === 'string' && isInWorkspace(step.file));
}

function folderRelativeLabel(folder: vscode.WorkspaceFolder, cwd: string, multiple: boolean): string | undefined {
  const relative = path.relative(folder.uri.fsPath, cwd);
  if (relative === '') {
    return folder.name;
  }
  if (!isInsideFolder(relative)) {
    return undefined;
  }
  const parts = relative.split(path.sep);
  const label = parts.join('/');
  if (multiple) {
    return `${folder.name}/${label}`;
  }
  return label;
}

function isInsideFolder(relative: string): boolean {
  return !relative.startsWith('..') && !path.isAbsolute(relative);
}

function folderLabel(cwd: string): string {
  const folders = vscode.workspace.workspaceFolders ?? [];
  for (const folder of folders) {
    const label = folderRelativeLabel(folder, cwd, folders.length > 1);
    if (label !== undefined) {
      return label;
    }
  }
  const parts = cwd.split(/[\\/]/).filter(Boolean);
  return parts.slice(-2).join('/');
}

function tourCwd(tour: Tour): string | undefined {
  if (typeof tour.cwd !== 'string') {
    return undefined;
  }
  return nonEmptyCwd(tour.cwd);
}

function nonEmptyCwd(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  if (value.trim() === '') {
    return undefined;
  }
  return value;
}

function cwdOf(tour: Tour, meta: SessionMeta | undefined): string | undefined {
  const candidate = tourCwd(tour) ?? meta?.cwd;
  return nonEmptyCwd(candidate);
}

function tourTitle(tour: Tour): string {
  if (typeof tour.title === 'string' && tour.title.trim() !== '') {
    return tour.title;
  }
  return 'Code tour';
}

function sectionTitles(tour: Tour): string[] {
  if (!Array.isArray(tour.sections)) {
    return [];
  }
  const titles = tour.sections.map((section) => section?.title);
  return titles.filter((title): title is string => typeof title === 'string');
}

function sessionKey(sessionId: string, cwd: string): string {
  if (!cwd) {
    return sessionId;
  }
  return `${sessionId}:${cwd}`;
}

function emptyToUndefined(value: string): string | undefined {
  if (!value) {
    return undefined;
  }
  return value;
}

function folderForCwd(cwd: string): string | undefined {
  if (!cwd) {
    return undefined;
  }
  return folderLabel(cwd);
}

function isProjectSession(cwd: string, group: Tour[]): boolean {
  if (cwd) {
    return isInWorkspace(cwd, true);
  }
  return group.some(hasFilesInProject);
}

function sessionTitle(meta: SessionMeta | undefined, last: HistoryTour): string {
  if (meta?.title) {
    const short = shortTitle(meta.title);
    if (short) {
      return short;
    }
  }
  return last.title;
}

function sessionStartedAt(isOnlyCwd: boolean, meta: SessionMeta | undefined, oldest: number): number {
  if (!isOnlyCwd) {
    return oldest;
  }
  const started = meta?.startedAt ?? oldest;
  return Math.min(started, oldest);
}

export class TourHistory implements vscode.Disposable {
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changeEmitter.event;
  private readonly cache = new Map<string, CachedTour>();
  private list: HistorySession[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | undefined;
  private isQueued = false;

  get sessions(): HistorySession[] {
    return this.list;
  }

  dispose(): void {
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.changeEmitter.dispose();
  }

  refreshSoon(): void {
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.refresh();
    }, REFRESH_DEBOUNCE_MS);
  }

  async refresh(): Promise<void> {
    if (this.running) {
      this.isQueued = true;
      return this.running;
    }
    this.running = this.load()
      .then((sessions) => {
        const isChanged = JSON.stringify(sessions) !== JSON.stringify(this.list);
        this.list = sessions;
        if (isChanged) {
          this.changeEmitter.fire();
        }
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

  private async load(): Promise<HistorySession[]> {
    const sessionIds = await this.readSessionIds();
    const sessions: HistorySession[] = [];
    for (const sessionId of sessionIds) {
      if (!isSafeId(sessionId)) {
        continue;
      }
      const loaded = await this.loadSession(sessionId);
      sessions.push(...loaded);
    }
    return sessions.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  private async readSessionIds(): Promise<string[]> {
    try {
      return await fs.readdir(SESSIONS_ROOT);
    } catch {
      return [];
    }
  }

  private async loadSession(sessionId: string): Promise<HistorySession[]> {
    const tours = await this.toursOf(sessionId);
    if (tours.length === 0) {
      return [];
    }
    const metaFile = sessionFile(sessionId, 'session.json');
    const meta = await readJson<SessionMeta>(metaFile);
    const byCwd = this.groupByCwd(tours, meta);
    const sessions: HistorySession[] = [];
    for (const [cwd, group] of byCwd) {
      const pendingEntries = group.map((tour) => this.toHistoryTour(sessionId, tour));
      const entries = await Promise.all(pendingEntries);
      entries.sort((a, b) => b.createdAt - a.createdAt);
      const isOnlyCwd = byCwd.size === 1;
      const historySession = this.toHistorySession({ sessionId, cwd, group, entries, meta, isOnlyCwd });
      sessions.push(historySession);
    }
    return sessions;
  }

  private groupByCwd(tours: Tour[], meta: SessionMeta | undefined): Map<string, Tour[]> {
    const byCwd = new Map<string, Tour[]>();
    for (const tour of tours) {
      const cwd = cwdOf(tour, meta) ?? '';
      const existing = byCwd.get(cwd) ?? [];
      byCwd.set(cwd, [...existing, tour]);
    }
    return byCwd;
  }

  private async toHistoryTour(sessionId: string, tour: Tour): Promise<HistoryTour> {
    const exchanges = await this.exchangesOf(sessionId, tour.id);
    return {
      sessionId,
      id: tour.id,
      title: tourTitle(tour),
      createdAt: tour.createdAt,
      stepCount: tour.steps.length,
      sections: sectionTitles(tour),
      questionCount: exchanges.filter((exchange) => exchange.question).length,
    };
  }

  private toHistorySession(input: HistorySessionInput): HistorySession {
    const { sessionId, cwd, entries, meta } = input;
    const newest = entries[0];
    const oldestTour = entries[entries.length - 1];
    const oldest = oldestTour.createdAt;
    return {
      key: sessionKey(sessionId, cwd),
      sessionId,
      cwd: emptyToUndefined(cwd),
      folder: folderForCwd(cwd),
      isInProject: isProjectSession(cwd, input.group),
      title: sessionTitle(meta, oldestTour),
      startedAt: sessionStartedAt(input.isOnlyCwd, meta, oldest),
      updatedAt: newest.createdAt,
      tours: entries,
    };
  }

  private async toursOf(sessionId: string): Promise<Tour[]> {
    const files = [sessionFile(sessionId, 'tour.json')];
    const historyDir = path.join(SESSIONS_ROOT, sessionId, 'history');
    let names: string[] = [];
    try {
      names = await fs.readdir(historyDir);
    } catch {
      names = [];
    }
    for (const name of names) {
      if (name.endsWith('.json') && !name.endsWith('.qa.json')) {
        const file = historyFile(sessionId, name);
        files.push(file);
      }
    }
    return this.uniqueTours(files);
  }

  private async uniqueTours(files: string[]): Promise<Tour[]> {
    const byId = new Map<string, Tour>();
    for (const file of files) {
      const tour = await this.readTour(file);
      if (isValidTour(tour)) {
        byId.set(tour.id, tour);
      }
    }
    const unique = byId.values();
    return [...unique];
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
    const file = historyFile(sessionId, `${tourId}.qa.json`);
    const saved = await readJson<SavedExchange[]>(file);
    if (!Array.isArray(saved)) {
      return [];
    }
    return saved.filter((x) => x && typeof x.id === 'string' && (x.question || x.answer));
  }
}
