import * as fs from 'fs/promises';
import { basename, oneBasedLabel } from '../shared/labels';
import type { TourStep } from '../shared/protocol';

export const MAX_QUESTION_LINES = 60;
const LINE_SEARCH_RADIUS = 40;

const LANGUAGES: Record<string, string> = {
  '.bash': 'bash',
  '.c': 'c',
  '.cc': 'cpp',
  '.cpp': 'cpp',
  '.cs': 'csharp',
  '.css': 'css',
  '.dockerfile': 'dockerfile',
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
  if (name === 'dockerfile') {
    return 'dockerfile';
  }
  if (name === 'makefile') {
    return 'makefile';
  }
  return LANGUAGES[file.slice(file.lastIndexOf('.')).toLowerCase()] ?? 'plaintext';
}

export function findStepLine(lines: string[], step: TourStep): number {
  const expected = Math.min(Math.max(0, step.line - 1), Math.max(0, lines.length - 1));
  const target = step.code?.trim();
  if (!target || (lines[expected] ?? '').trim() === target) {
    return expected;
  }
  for (let distance = 1; distance <= LINE_SEARCH_RADIUS; distance++) {
    const above = expected - distance;
    const below = expected + distance;
    if (above >= 0 && (lines[above] ?? '').trim() === target) {
      return above;
    }
    if (below < lines.length && (lines[below] ?? '').trim() === target) {
      return below;
    }
  }
  return expected;
}

export function rangeCode(lines: string[], start: number, end: number): string {
  const last = Math.min(end, start + MAX_QUESTION_LINES - 1, lines.length - 1);
  const selected: string[] = [];
  for (let line = start; line <= last; line++) {
    selected.push(lines[line] ?? '');
  }
  const indents = selected
    .filter((line) => line.trim() !== '')
    .map((line) => line.length - line.trimStart().length);
  const indent = indents.length > 0 ? Math.min(...indents) : 0;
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

export async function resolveStep(step: TourStep): Promise<ResolvedStep> {
  const language = languageOf(step.file);
  let lines: string[] = [];
  try {
    lines = (await fs.readFile(step.file, 'utf8')).split(/\r?\n/);
  } catch {
    return {
      file: step.file,
      line: Math.max(0, step.line - 1),
      endLine: Math.max(0, (step.endLine ?? step.line) - 1),
      code: step.code ?? '',
      language,
    };
  }
  const line = findStepLine(lines, step);
  const span = step.endLine !== undefined ? Math.max(0, step.endLine - step.line) : 0;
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
