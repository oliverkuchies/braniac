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

const MAX_TITLE_LENGTH = 90;

const WRAPPER_TAG = /<[\\/]?(?:pasted_content|system-reminder|command-[\w-]+|local-command-[\w-]+)\b[^>]*>/g;

export function cleanTitle(text: string): string {
  return text.replace(WRAPPER_TAG, ' ').replace(/\s+/g, ' ').trim();
}

export function shortTitle(text: string): string {
  const line = cleanTitle(text);
  if (line.length > MAX_TITLE_LENGTH) {
    return `${line.slice(0, MAX_TITLE_LENGTH - 1)}…`;
  }
  return line;
}
