import * as fs from 'fs/promises';

import { basename, oneBasedLabel } from '../shared/labels';
import type { TourStep } from '../shared/protocol';

export const MAX_QUESTION_LINES = 60;
const LINE_SEARCH_RADIUS = 40;
const PLAIN_TEXT = 'plaintext';
const DOCKERFILE = 'dockerfile';

const LANGUAGES: Record<string, string> = {
  '.bash': 'bash',
  '.c': 'c',
  '.cc': 'cpp',
  '.cpp': 'cpp',
  '.cs': 'csharp',
  '.css': 'css',
  '.dockerfile': DOCKERFILE,
  '.ex': 'elixir',
  '.exs': 'elixir',
  '.go': 'go',
  '.graphql': 'graphql',
  '.h': 'c',
  '.hpp': 'cpp',
  '.html': 'xml',
  '.java': 'java',
  '.js': 'javascript',
  '.json': 'json',
  '.jsx': 'javascript',
  '.kt': 'kotlin',
  '.kts': 'kotlin',
  '.lua': 'lua',
  '.md': 'markdown',
  '.mjs': 'javascript',
  '.php': 'php',
  '.pl': 'perl',
  '.proto': 'protobuf',
  '.py': 'python',
  '.rb': 'ruby',
  '.rs': 'rust',
  '.scala': 'scala',
  '.scss': 'scss',
  '.sh': 'bash',
  '.sql': 'sql',
  '.svelte': 'xml',
  '.swift': 'swift',
  '.toml': 'ini',
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.vue': 'xml',
  '.yaml': 'yaml',
  '.yml': 'yaml',
  '.zsh': 'bash',
};

export function languageOf(file: string): string {
  const name = basename(file).toLowerCase();
  if (name === DOCKERFILE) {
    return DOCKERFILE;
  }
  if (name === 'makefile') {
    return 'makefile';
  }
  const dot = file.lastIndexOf('.');
  const extension = file.slice(dot).toLowerCase();
  return LANGUAGES[extension] ?? PLAIN_TEXT;
}

function lineText(lines: string[], index: number): string {
  const value = lines[index] ?? '';
  return value.trim();
}

function lineMatches(lines: string[], index: number, target: string): boolean {
  if (index < 0 || index >= lines.length) {
    return false;
  }
  return lineText(lines, index) === target;
}

function clampLine(line: number, lineCount: number): number {
  const lower = Math.max(0, line);
  const upper = Math.max(0, lineCount - 1);
  return Math.min(lower, upper);
}

function searchAround(lines: string[], expected: number, target: string): number | undefined {
  for (let distance = 1; distance <= LINE_SEARCH_RADIUS; distance++) {
    const above = expected - distance;
    if (lineMatches(lines, above, target)) {
      return above;
    }
    const below = expected + distance;
    if (lineMatches(lines, below, target)) {
      return below;
    }
  }
  return undefined;
}

export function findStepLine(lines: string[], step: TourStep): number {
  const expected = clampLine(step.line - 1, lines.length);
  const target = step.code?.trim();
  if (!target || lineText(lines, expected) === target) {
    return expected;
  }
  const found = searchAround(lines, expected, target);
  if (found !== undefined) {
    return found;
  }
  return expected;
}

function minimumIndent(lines: string[]): number {
  const indents = lines.filter((line) => line.trim() !== '').map((line) => line.length - line.trimStart().length);
  if (indents.length === 0) {
    return 0;
  }
  return Math.min(...indents);
}

export function rangeCode(lines: string[], start: number, end: number): string {
  const last = Math.min(end, start + MAX_QUESTION_LINES - 1, lines.length - 1);
  const selected: string[] = [];
  for (let line = start; line <= last; line++) {
    selected.push(lines[line] ?? '');
  }
  const indent = minimumIndent(selected);
  return selected
    .map((line) => line.slice(indent))
    .join('\n')
    .trimEnd();
}

export type ResolvedStep = {
  file: string;
  line: number;
  endLine: number;
  code: string;
  language: string;
};

function unresolvableStep(step: TourStep, language: string): ResolvedStep {
  return {
    file: step.file,
    line: Math.max(0, step.line - 1),
    endLine: Math.max(0, (step.endLine ?? step.line) - 1),
    code: step.code ?? '',
    language,
  };
}

export async function resolveStep(step: TourStep): Promise<ResolvedStep> {
  const language = languageOf(step.file);
  let content: string;
  try {
    content = await fs.readFile(step.file, 'utf8');
  } catch {
    return unresolvableStep(step, language);
  }
  const lines = content.split(/\r?\n/);
  const line = findStepLine(lines, step);
  let span = 0;
  if (step.endLine !== undefined) {
    span = Math.max(0, step.endLine - step.line);
  }
  const endLine = Math.min(line + span, lines.length - 1);
  return {
    file: step.file,
    line,
    endLine,
    code: rangeCode(lines, line, endLine),
    language,
  };
}

export function whereLabel(file: string, line: number, endLine: number): string {
  return `${basename(file)} · ${oneBasedLabel(line + 1, endLine + 1)}`;
}
