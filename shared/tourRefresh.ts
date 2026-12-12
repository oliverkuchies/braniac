import type { TourStep } from './protocol';

const MIN_ANCHOR_LENGTH = 4;
const GENERIC_LINE = /^[\s{}()[\];,.:]+$/;
const GROW_WINDOW = 80;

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

function findStart(lines: string[], step: TourStep): number | undefined {
  const old = Math.max(0, step.line - 1);
  const block = sourceLines(step);
  const candidates: { text: string; offset: number }[] = [];
  block.forEach((line, offset) => {
    const text = line.trim();
    if (meaningful(text) && !candidates.some((candidate) => candidate.text === text)) {
      candidates.push({ text, offset });
    }
  });
  if (candidates.length === 0) {
    return undefined;
  }
  let best: { start: number; distance: number; offset: number } | undefined;
  for (const candidate of candidates) {
    for (let index = 0; index < lines.length; index++) {
      if (lines[index].trim() !== candidate.text) {
        continue;
      }
      const start = index - candidate.offset;
      if (start < 0) {
        continue;
      }
      const distance = Math.abs(start - old);
      const better =
        !best ||
        distance < best.distance ||
        (distance === best.distance && candidate.offset < best.offset);
      if (better) {
        best = { start, distance, offset: candidate.offset };
      }
    }
  }
  return best?.start;
}

function findEnd(lines: string[], step: TourStep, start: number): number {
  const span = step.endLine !== undefined ? Math.max(0, step.endLine - step.line) : 0;
  const fallback = Math.min(start + span, lines.length - 1);
  if (span === 0) {
    return fallback;
  }
  const block = sourceLines(step);
  const matches =
    start + block.length <= lines.length &&
    block.every((line, offset) => lines[start + offset].trim() === line.trim());
  if (matches) {
    return start + block.length - 1;
  }
  const lastLine = [...block].reverse().find((line) => line.trim() !== '');
  const last = lastLine?.trim();
  if (!last) {
    return fallback;
  }
  const indent = (lastLine ?? '').match(/^\s*/)?.[0] ?? '';
  const limit = Math.min(lines.length - 1, start + span + GROW_WINDOW);
  let best: { index: number; distance: number } | undefined;
  let fallbackMatch: { index: number; distance: number } | undefined;
  for (let index = start; index <= limit; index++) {
    if (lines[index].trim() !== last) {
      continue;
    }
    const distance = Math.abs(index - (start + span));
    if (!fallbackMatch || distance < fallbackMatch.distance) {
      fallbackMatch = { index, distance };
    }
    const candidateIndent = lines[index].match(/^\s*/)?.[0] ?? '';
    if (candidateIndent !== indent) {
      continue;
    }
    if (!best || distance < best.distance) {
      best = { index, distance };
    }
  }
  return best?.index ?? fallbackMatch?.index ?? fallback;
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
  const code = lines[start].trim();
  const line = start + 1;
  const endLine = step.endLine !== undefined ? end + 1 : undefined;
  if (step.line === line && step.endLine === endLine && step.code === code && step.source === source) {
    return undefined;
  }
  return { ...step, line, endLine, code, source };
}

export function refreshTourSteps(
  steps: TourStep[],
  file: string,
  text: string,
): { steps: TourStep[]; changed: boolean } {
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
  return { steps: changed ? next : steps, changed };
}
