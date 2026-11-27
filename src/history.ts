import * as fs from 'fs/promises';
import * as path from 'path';
import * as vscode from 'vscode';
import {
  SavedExchange,
  SessionMeta,
  Tour,
  historyFile,
  isInWorkspace,
  isSafeId,
  readJson,
  sessionFile,
} from './bridge';
import { SESSIONS_ROOT } from './braniacPaths';

export type HistoryTour = {
  sessionId: string;
  id: string;
  title: string;
  createdAt: number;
  stepCount: number;
  questionCount: number;
  sections: string[];
};

export type HistorySession = {
  key: string;
  sessionId: string;
  cwd?: string;
  folder?: string;
  isInProject: boolean;
  title: string;
  startedAt: number;
  updatedAt: number;
  tours: HistoryTour[];
};

type CachedTour = { mtime: number; tour: Tour | undefined };

const REFRESH_DEBOUNCE_MS = 250;
const MAX_TITLE_LENGTH = 90;

const WRAPPER_TAG = /<[\\/]?(?:pasted_content|system-reminder|command-[\w-]+|local-command-[\w-]+)\b[^>]*>/g;

export function cleanTitle(text: string): string {
  return text.replace(WRAPPER_TAG, ' ').replace(/\s+/g, ' ').trim();
}

function shortTitle(text: string): string {
  const line = cleanTitle(text);
  return line.length > MAX_TITLE_LENGTH ? `${line.slice(0, MAX_TITLE_LENGTH - 1)}…` : line;
}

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

function folderLabel(cwd: string): string {
  const folders = vscode.workspace.workspaceFolders ?? [];
  for (const folder of folders) {
    const relative = path.relative(folder.uri.fsPath, cwd);
    if (relative === '') {
      return folder.name;
    }
    if (!relative.startsWith('..') && !path.isAbsolute(relative)) {
      const label = relative.split(path.sep).join('/');
      return folders.length > 1 ? `${folder.name}/${label}` : label;
    }
  }
  return cwd.split(/[\\/]/).filter(Boolean).slice(-2).join('/');
}

function cwdOf(tour: Tour, meta: SessionMeta | undefined): string | undefined {
  const cwd = typeof tour.cwd === 'string' && tour.cwd.trim() !== '' ? tour.cwd : meta?.cwd;
  return cwd && cwd.trim() !== '' ? cwd : undefined;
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

  async open(
    sessionId: string,
    tourId: string,
  ): Promise<{ tour: Tour; exchanges: SavedExchange[] } | undefined> {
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
    return { tour: { ...tour, sessionId }, exchanges: await this.exchangesOf(sessionId, tourId) };
  }

  private async load(): Promise<HistorySession[]> {
    let sessionIds: string[];
    try {
      sessionIds = await fs.readdir(SESSIONS_ROOT);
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
      const meta = await readJson<SessionMeta>(sessionFile(sessionId, 'session.json'));
      const byCwd = this.groupByCwd(tours, meta);
      for (const [cwd, group] of byCwd) {
        const entries = await Promise.all(group.map((tour) => this.toHistoryTour(sessionId, tour)));
        entries.sort((a, b) => b.createdAt - a.createdAt);
        sessions.push(this.toHistorySession(sessionId, cwd, group, entries, meta, byCwd.size === 1));
      }
    }
    return sessions.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  private groupByCwd(tours: Tour[], meta: SessionMeta | undefined): Map<string, Tour[]> {
    const byCwd = new Map<string, Tour[]>();
    for (const tour of tours) {
      const cwd = cwdOf(tour, meta) ?? '';
      byCwd.set(cwd, [...(byCwd.get(cwd) ?? []), tour]);
    }
    return byCwd;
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
      folder: cwd ? folderLabel(cwd) : undefined,
      isInProject: cwd ? isInWorkspace(cwd, true) : group.some(hasFilesInProject),
      title: (meta?.title && shortTitle(meta.title)) || entries[entries.length - 1].title,
      startedAt: isOnlyCwd ? Math.min(meta?.startedAt ?? oldest, oldest) : oldest,
      updatedAt: entries[0].createdAt,
      tours: entries,
    };
  }

  private async toursOf(sessionId: string): Promise<Tour[]> {
    const files = [sessionFile(sessionId, 'tour.json')];
    let names: string[] = [];
    try {
      names = await fs.readdir(path.join(SESSIONS_ROOT, sessionId, 'history'));
    } catch {
      names = [];
    }
    for (const name of names) {
      if (name.endsWith('.json') && !name.endsWith('.qa.json')) {
        files.push(historyFile(sessionId, name));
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
    const saved = await readJson<SavedExchange[]>(historyFile(sessionId, `${tourId}.qa.json`));
    return Array.isArray(saved)
      ? saved.filter((x) => x && typeof x.id === 'string' && (x.question || x.answer))
      : [];
  }
}
