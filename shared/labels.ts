import type { TourStep } from './protocol';

export function basename(file: string): string {
  return file.split(/[\\/]/).filter(Boolean).pop() ?? file;
}

export function lineLabel(start: number, end: number): string {
  if (end > start) {
    return `lines ${start + 1}–${end + 1}`;
  }
  return `line ${start + 1}`;
}

export function oneBasedLabel(line: number, endLine: number | undefined): string {
  return lineLabel(line - 1, (endLine ?? line) - 1);
}

export function stepTitle(step: TourStep): string {
  return step.title ?? basename(step.file);
}
