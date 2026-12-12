import * as vscode from 'vscode';

import { lineLabel, oneBasedLabel, stepTitle } from '../shared/labels';
import type { SectionKind, TourStep } from '../shared/protocol';

export { lineLabel, oneBasedLabel, stepTitle };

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

type LineSearch = { document: vscode.TextDocument; target: string; expected: number };

function minIndent(indents: number[]): number {
  if (indents.length === 0) {
    return 0;
  }
  return Math.min(...indents);
}

export function rangeCode(document: vscode.TextDocument, start: number, end: number): string {
  const last = Math.min(end, start + MAX_QUESTION_LINES - 1, document.lineCount - 1);
  const lines: string[] = [];
  for (let line = start; line <= last; line++) {
    lines.push(document.lineAt(line).text);
  }
  const indents = lines.filter((line) => line.trim() !== '').map((line) => line.length - line.trimStart().length);
  const indent = minIndent(indents);
  return lines
    .map((line) => line.slice(indent))
    .join('\n')
    .trimEnd();
}

function lineMatches(document: vscode.TextDocument, line: number, target: string): boolean {
  return document.lineAt(line).text.trim() === target;
}

function matchAbove(search: LineSearch, line: number): number | undefined {
  if (line < 0) {
    return undefined;
  }
  if (!lineMatches(search.document, line, search.target)) {
    return undefined;
  }
  return line;
}

function matchBelow(search: LineSearch, line: number): number | undefined {
  if (line >= search.document.lineCount) {
    return undefined;
  }
  if (!lineMatches(search.document, line, search.target)) {
    return undefined;
  }
  return line;
}

function findAtDistance(search: LineSearch, distance: number): number | undefined {
  const above = matchAbove(search, search.expected - distance);
  if (above !== undefined) {
    return above;
  }
  return matchBelow(search, search.expected + distance);
}

function searchNearby(search: LineSearch): number | undefined {
  for (let distance = 1; distance <= LINE_SEARCH_RADIUS; distance++) {
    const found = findAtDistance(search, distance);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

export function findStepLine(document: vscode.TextDocument, step: TourStep): number {
  const clamped = Math.max(0, step.line - 1);
  const expected = Math.min(clamped, document.lineCount - 1);
  const target = step.code?.trim();
  if (!target) {
    return expected;
  }
  if (lineMatches(document, expected, target)) {
    return expected;
  }
  const found = searchNearby({ document, target, expected });
  if (found !== undefined) {
    return found;
  }
  return expected;
}
