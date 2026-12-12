import type { Answer, GlossaryEntry, SavedExchange } from './protocol';
import type { Exchange } from './model';

const ANSWER_TIMEOUT_MS = 120_000;
const MAX_EXCHANGES = 20;

type Anchors = { file?: string; line?: number; endLine?: number };

export type Attached = {
  exchange: Exchange;
  sessionId: string;
  tourId: string;
};

function tourKey(sessionId: string, tourId: string): string {
  return `${sessionId}\u0000${tourId}`;
}

function splitKey(key: string): { sessionId: string; tourId: string } {
  const [sessionId = '', tourId = ''] = key.split('\u0000');
  return { sessionId, tourId };
}

export function mergeGlossary(base: GlossaryEntry[] | undefined, exchanges: Exchange[]): GlossaryEntry[] {
  const byTerm = new Map<string, GlossaryEntry>();
  for (const entries of [base ?? [], ...exchanges.map((exchange) => exchange.glossary ?? [])]) {
    for (const entry of entries) {
      if (typeof entry?.term === 'string' && typeof entry.definition === 'string' && entry.term.trim() !== '') {
        byTerm.set(entry.term.trim().toLowerCase(), { term: entry.term.trim(), definition: entry.definition });
      }
    }
  }
  return [...byTerm.values()];
}

export class TourExchanges {
  private readonly buffers = new Map<string, Exchange[]>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly latestBySession = new Map<string, string>();
  private currentKey = '';

  constructor(private readonly onChange: () => void) {}

  get all(): Exchange[] {
    return this.buffer(this.currentKey);
  }

  select(sessionId: string, tourId: string): void {
    const key = tourKey(sessionId, tourId);
    this.currentKey = key;
    this.latestBySession.set(sessionId, key);
  }

  remember(sessionId: string, tourId: string): void {
    this.latestBySession.set(sessionId, tourKey(sessionId, tourId));
  }

  replace(exchanges: Exchange[]): void {
    this.clearTimers();
    const items = this.buffer(this.currentKey);
    items.length = 0;
    const { sessionId } = splitKey(this.currentKey);
    for (const exchange of exchanges.slice(-MAX_EXCHANGES)) {
      items.push(sessionId ? { ...exchange, sessionId: exchange.sessionId ?? sessionId } : exchange);
    }
    for (const exchange of items) {
      if (exchange.isPending) {
        this.scheduleTimeout(exchange);
      }
    }
  }

  add(exchange: Exchange): void {
    const items = this.buffer(this.currentKey);
    this.dropOldest(items, 1);
    const { sessionId } = splitKey(this.currentKey);
    items.push(sessionId && !exchange.sessionId ? { ...exchange, sessionId } : exchange);
    this.scheduleTimeout(items[items.length - 1]);
  }

  answer(answer: Answer, anchors: Anchors, sessionId?: string): Attached {
    if (sessionId === undefined) {
      return this.attachTo(this.currentKey, answer, anchors);
    }
    return this.attachTo(this.keyForSession(sessionId), answer, anchors);
  }

  glossary(base: GlossaryEntry[] | undefined): GlossaryEntry[] {
    return mergeGlossary(base, this.buffer(this.currentKey));
  }

  saved(): SavedExchange[] {
    return this.savedFrom(this.buffer(this.currentKey));
  }

  savedFor(sessionId: string, tourId: string): SavedExchange[] {
    return this.savedFrom(this.buffer(tourKey(sessionId, tourId)));
  }

  clearTimers(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }

  dispose(): void {
    this.clearTimers();
  }

  private attachTo(key: string, answer: Answer, anchors: Anchors): Attached {
    const items = this.buffer(key);
    const { sessionId, tourId } = splitKey(key);
    const pending = [...items].reverse().find((exchange) => exchange.isPending);
    if (pending) {
      pending.answer = answer.text;
      pending.isPending = false;
      pending.isStale = false;
      pending.sessionId = pending.sessionId ?? sessionId;
      pending.file = answer.file ?? pending.file ?? anchors.file;
      pending.line = answer.line ?? pending.line ?? anchors.line;
      pending.endLine = answer.line !== undefined ? answer.endLine : (pending.endLine ?? anchors.endLine);
      pending.glossary = answer.glossary;
      this.clearTimer(pending.id);
      return { exchange: pending, sessionId, tourId };
    }

    this.dropOldest(items, 1);
    const exchange: Exchange = {
      id: answer.id,
      sessionId,
      answer: answer.text,
      file: answer.file ?? anchors.file,
      line: answer.line ?? anchors.line,
      endLine: answer.line !== undefined ? answer.endLine : anchors.endLine,
      isPending: false,
      isStale: false,
      glossary: answer.glossary,
    };
    items.push(exchange);
    return { exchange, sessionId, tourId };
  }

  private keyForSession(sessionId: string): string {
    const prefix = `${sessionId}\u0000`;
    let candidate: string | undefined;
    for (const [key, items] of this.buffers) {
      if (key.startsWith(prefix) && items.some((exchange) => exchange.isPending)) {
        candidate = key;
      }
    }
    if (candidate !== undefined) {
      return candidate;
    }
    const latest = this.latestBySession.get(sessionId);
    if (latest !== undefined) {
      return latest;
    }
    return tourKey(sessionId, '');
  }

  private buffer(key: string): Exchange[] {
    let items = this.buffers.get(key);
    if (!items) {
      items = [];
      this.buffers.set(key, items);
    }
    return items;
  }

  private savedFrom(items: Exchange[]): SavedExchange[] {
    return items.map((exchange) => ({
      id: exchange.id,
      question: exchange.question,
      answer: exchange.answer,
      file: exchange.file,
      line: exchange.line,
      endLine: exchange.endLine,
      glossary: exchange.glossary,
    }));
  }

  private dropOldest(items: Exchange[], count: number): void {
    while (items.length + count > MAX_EXCHANGES) {
      const removed = items.shift();
      if (removed) {
        this.clearTimer(removed.id);
      }
    }
  }

  private scheduleTimeout(exchange: Exchange): void {
    this.timers.set(
      exchange.id,
      setTimeout(() => {
        if (!exchange.isPending) {
          return;
        }
        exchange.isStale = true;
        this.timers.delete(exchange.id);
        this.onChange();
      }, ANSWER_TIMEOUT_MS),
    );
  }

  private clearTimer(id: string): void {
    const timer = this.timers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(id);
    }
  }
}
