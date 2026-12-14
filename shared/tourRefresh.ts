import type { TourStep } from './protocol';

const MIN_ANCHOR_LENGTH = 4;
const GENERIC_LINE = /^[\s{}()[\];,.:]+$/;
const GROW_WINDOW = 80;

type Candidate = { text: string; offset: number };
type BestStart = { start: number; distance: number; offset: number };
type StartSearch = { lines: string[]; old: number; best?: BestStart };
type EndMatch = { index: number; distance: number };
type EndScan = {
  lines: string[];
  last: string;
  indent: string;
  target: number;
  limit: number;
  best?: EndMatch;
  fallbackMatch?: EndMatch;
};
type StepPatch = { line: number; endLine?: number; code: string; source: string };
type RefreshTourResult = { steps: TourStep[]; changed: boolean };

export function sameFile(a: string, b: string): boolean {
  return a.replace(/\\/g, '/') === b.replace(/\\/g, '/');
}

function meaningful(line: string | undefined): boolean {
  const value = (line ?? '').trim();
  return value.length >= MIN_ANCHOR_LENGTH && !GENERIC_LINE.test(value);
}

function sourceLines(step: TourStep): string[] {
  return (step.source ?? step.code ?? '').split(/\r?\n/);
}

function blockCandidates(step: TourStep): Candidate[] {
  const block = sourceLines(step);
  const candidates: Candidate[] = [];
  block.forEach((line, offset) => {
    const text = line.trim();
    const known = candidates.some((candidate) => candidate.text === text);
    if (meaningful(text) && !known) {
      candidates.push({ text, offset });
    }
  });
  return candidates;
}

function isBetterStart(candidate: BestStart, best: BestStart | undefined): boolean {
  if (!best) {
    return true;
  }
  if (candidate.distance < best.distance) {
    return true;
  }
  if (candidate.distance > best.distance) {
    return false;
  }
  return candidate.offset < best.offset;
}

function scanCandidate(state: StartSearch, candidate: Candidate): void {
  state.lines.forEach((line, index) => {
    if (line.trim() !== candidate.text) {
      return;
    }
    const start = index - candidate.offset;
    if (start < 0) {
      return;
    }
    const distance = Math.abs(start - state.old);
    const next = { start, distance, offset: candidate.offset };
    if (isBetterStart(next, state.best)) {
      state.best = next;
    }
  });
}

function findStart(lines: string[], step: TourStep): number | undefined {
  const candidates = blockCandidates(step);
  if (candidates.length === 0) {
    return undefined;
  }
  const state: StartSearch = { lines, old: Math.max(0, step.line - 1) };
  for (const candidate of candidates) {
    scanCandidate(state, candidate);
  }
  return state.best?.start;
}

function lineSpan(step: TourStep): number {
  if (step.endLine === undefined) {
    return 0;
  }
  return Math.max(0, step.endLine - step.line);
}

function blockMatches(lines: string[], block: string[], start: number): boolean {
  if (start + block.length > lines.length) {
    return false;
  }
  return block.every((line, offset) => lines[start + offset].trim() === line.trim());
}

function lastBlockLine(block: string[]): string | undefined {
  return [...block].reverse().find((line) => line.trim() !== '');
}

function leadingWhitespace(line: string | undefined): string {
  if (!line) {
    return '';
  }
  const match = line.match(/^\s*/);
  if (!match) {
    return '';
  }
  return match[0];
}

function closerMatch(candidate: EndMatch, best: EndMatch | undefined): boolean {
  if (!best) {
    return true;
  }
  return candidate.distance < best.distance;
}

function scanEndLine(state: EndScan, index: number): void {
  const line = state.lines[index];
  if (line.trim() !== state.last) {
    return;
  }
  const distance = Math.abs(index - state.target);
  const match = { index, distance };
  if (closerMatch(match, state.fallbackMatch)) {
    state.fallbackMatch = match;
  }
  if (leadingWhitespace(line) !== state.indent) {
    return;
  }
  if (closerMatch(match, state.best)) {
    state.best = match;
  }
}

function searchEnd(state: EndScan, start: number): EndScan {
  for (let index = start; index <= state.limit; index++) {
    scanEndLine(state, index);
  }
  return state;
}

function endIndexOf(state: EndScan, fallback: number): number {
  if (state.best) {
    return state.best.index;
  }
  if (state.fallbackMatch) {
    return state.fallbackMatch.index;
  }
  return fallback;
}

function findEnd(lines: string[], step: TourStep, start: number): number {
  const span = lineSpan(step);
  const fallback = Math.min(start + span, lines.length - 1);
  if (span === 0) {
    return fallback;
  }
  const block = sourceLines(step);
  if (blockMatches(lines, block, start)) {
    return start + block.length - 1;
  }
  const lastLine = lastBlockLine(block);
  if (!lastLine) {
    return fallback;
  }
  const last = lastLine.trim();
  const indent = leadingWhitespace(lastLine);
  const limit = Math.min(lines.length - 1, start + span + GROW_WINDOW);
  const state: EndScan = {
    lines,
    last,
    indent,
    target: start + span,
    limit,
  };
  searchEnd(state, start);
  return endIndexOf(state, fallback);
}

function endLineOf(step: TourStep, end: number): number | undefined {
  if (step.endLine === undefined) {
    return undefined;
  }
  return end + 1;
}

function samePatch(step: TourStep, patch: StepPatch): boolean {
  return (
    step.line === patch.line &&
    step.endLine === patch.endLine &&
    step.code === patch.code &&
    step.source === patch.source
  );
}

export function refreshStep(step: TourStep, text: string): TourStep | undefined {
  const lines = text.split(/\r?\n/);
  const start = findStart(lines, step);
  if (start === undefined) {
    return undefined;
  }
  const end = findEnd(lines, step, start);
  const source = lines
    .slice(start, end + 1)
    .join('\n')
    .trimEnd();
  const patch: StepPatch = {
    line: start + 1,
    endLine: endLineOf(step, end),
    code: lines[start].trim(),
    source,
  };
  if (samePatch(step, patch)) {
    return undefined;
  }
  return { ...step, ...patch };
}

export function refreshTourSteps(steps: TourStep[], file: string, text: string): RefreshTourResult {
  let changed = false;
  const next = steps.map((step) => {
    if (!sameFile(step.file, file)) {
      return step;
    }
    const refreshed = refreshStep(step, text);
    if (!refreshed) {
      return step;
    }
    changed = true;
    return refreshed;
  });
  if (changed) {
    return { steps: next, changed };
  }
  return { steps, changed };
}
