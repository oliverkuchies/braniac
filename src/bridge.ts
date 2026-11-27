import * as fs from 'fs/promises';
import * as path from 'path';
import * as vscode from 'vscode';
import { SectionKind } from './model';
import { SESSIONS_ROOT } from './braniacPaths';

export type { SectionKind };

export type GlossaryEntry = { term: string; definition: string };

export type TourSection = { title: string; kind?: SectionKind; summary?: string };

export type Complexity = { time?: string; space?: string; note?: string };

export type TourStep = {
  file: string;
  section?: number;
  line: number;
  endLine?: number;
  code?: string;
  title?: string;
  what: string;
  explain?: string;
  complexity?: Complexity;
  note?: string;
  why?: string;
  take?: string;
  learn?: string;
  watch?: string;
};

export type Tour = {
  id: string;
  sessionId: string;
  title: string;
  cwd?: string;
  overview?: string;
  benefit?: string;
  question?: string;
  glossary?: GlossaryEntry[];
  createdAt: number;
  sections?: TourSection[];
  steps: TourStep[];
};

export type SessionMeta = {
  sessionId: string;
  cwd?: string;
  root?: string;
  title?: string;
  startedAt?: number;
  updatedAt?: number;
};

export type SavedExchange = {
  id: string;
  question?: string;
  answer?: string;
  file?: string;
  line?: number;
  endLine?: number;
  glossary?: GlossaryEntry[];
};

export type Answer = {
  id: string;
  text: string;
  file?: string;
  line?: number;
  endLine?: number;
  glossary?: GlossaryEntry[];
  at: number;
};

export type Question = {
  id: string;
  tourId?: string;
  question: string;
  file: string;
  line: number;
  endLine: number;
  step?: number;
  total?: number;
  code?: string;
  stepTitle?: string;
  section?: string;
  askedAt: number;
};

export type Position =
  | {
      tourId: string;
      step: number;
      total: number;
      file: string;
      line: number;
      endLine: number;
      code: string;
      title?: string;
      section?: string;
      updatedAt: number;
    }
  | { tourId: string; ended: true; updatedAt: number };

export async function readJson<T>(file: string): Promise<T | undefined> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as T;
  } catch {
    return undefined;
  }
}

export async function writeJson(file: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temp, JSON.stringify(value));
  await fs.rename(temp, file);
}

export function sessionFile(sessionId: string, name: string): string {
  return path.join(SESSIONS_ROOT, sessionId, name);
}

export function isSafeId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

export function historyFile(sessionId: string, name: string): string {
  return path.join(SESSIONS_ROOT, sessionId, 'history', name);
}

export function isInWorkspace(file: string, isFolderAllowed = false): boolean {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    return true;
  }
  return folders.some((folder) => {
    const relative = path.relative(folder.uri.fsPath, file);
    if (relative === '') {
      return isFolderAllowed;
    }
    return !relative.startsWith('..') && !path.isAbsolute(relative);
  });
}
