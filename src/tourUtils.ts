import * as path from 'path';
import * as vscode from 'vscode';
import type { SectionKind, TourStep } from './bridge';

export const MAX_QUESTION_LINES = 60;
const LINE_SEARCH_RADIUS = 40;

export const SECTION_ICONS: Record<SectionKind, string> = {
  data: 'database',
  api: 'plug',
  logic: 'symbol-method',
  ui: 'layout',
  types: 'symbol-interface',
  tests: 'beaker',
  tooling: 'tools',
  config: 'settings-gear',
  docs: 'book',
  other: 'circle-small',
};

export type Range = { file: string; line: number; endLine: number };

export function lineLabel(start: number, end: number): string {
  return end > start ? `lines ${start + 1}–${end + 1}` : `line ${start + 1}`;
}

export function oneBasedLabel(line: number, endLine: number | undefined): string {
  return lineLabel(line - 1, (endLine ?? line) - 1);
}

export function stepTitle(step: TourStep): string {
  return step.title ?? path.basename(step.file);
}

export function rangeCode(document: vscode.TextDocument, start: number, end: number): string {
  const last = Math.min(end, start + MAX_QUESTION_LINES - 1, document.lineCount - 1);
  const lines: string[] = [];
  for (let line = start; line <= last; line++) {
    lines.push(document.lineAt(line).text);
  }
  const indents = lines.filter((line) => line.trim() !== '').map((line) => line.length - line.trimStart().length);
  const indent = indents.length > 0 ? Math.min(...indents) : 0;
  return lines
    .map((line) => line.slice(indent))
    .join('\n')
    .trimEnd();
}

export function findStepLine(document: vscode.TextDocument, step: TourStep): number {
  const expected = Math.min(Math.max(0, step.line - 1), document.lineCount - 1);
  const target = step.code?.trim();
  if (!target || document.lineAt(expected).text.trim() === target) {
    return expected;
  }
  for (let distance = 1; distance <= LINE_SEARCH_RADIUS; distance++) {
    const above = expected - distance;
    const below = expected + distance;
    if (above >= 0 && document.lineAt(above).text.trim() === target) {
      return above;
    }
    if (below < document.lineCount && document.lineAt(below).text.trim() === target) {
      return below;
    }
  }
  return expected;
}
