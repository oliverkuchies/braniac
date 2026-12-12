import * as fs from 'fs/promises';
import * as path from 'path';
import * as vscode from 'vscode';

import { SESSIONS_ROOT } from './braniacPaths';

export type {
  Answer,
  Complexity,
  GlossaryEntry,
  Position,
  Question,
  QuizActivity,
  SavedExchange,
  SectionKind,
  SessionMeta,
  Tour,
  TourSection,
  TourStep,
} from '../shared/protocol';

export async function readJson<T>(file: string): Promise<T | undefined> {
  try {
    const body = await fs.readFile(file, 'utf8');
    return JSON.parse(body) as T;
  } catch {
    return undefined;
  }
}

export async function writeJson(file: string, value: unknown): Promise<void> {
  const directory = path.dirname(file);
  await fs.mkdir(directory, { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  const body = JSON.stringify(value);
  await fs.writeFile(temp, body);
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
