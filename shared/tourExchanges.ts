import type { Exchange } from './model';
import type { Answer, GlossaryEntry, SavedExchange } from './protocol';

const ANSWER_TIMEOUT_MS = 120_000;
const MAX_EXCHANGES = 20;

type Anchors = { file?: string; line?: number; endLine?: number };

type SplitKey = { sessionId: string; tourId: string };

type PendingUpdate = {
  pending: Exchange;
  answer: Answer;
  anchors: Anchors;
  sessionId: string;
};

export type Attached = {
  exchange: Exchange;
  sessionId: string;
  tourId: string;
};

function tourKey(sessionId: string, tourId: string): string {
  return `${sessionId}\u0000${tourId}`;
}

function splitKey(key: string): SplitKey {
  const [sessionId = '', tourId = ''] = key.split('\u0000');
  return { sessionId, tourId };
}

function isValidGlossaryEntry(entry: GlossaryEntry | undefined): entry is GlossaryEntry {
  if (!entry) {
    return false;
  }
  if (typeof entry.term !== 'string') {
    return false;
  }
  if (typeof entry.definition !== 'string') {
    return false;
  }
  return entry.term.trim() !== '';
}

function addGlossaryEntry(byTerm: Map<string, GlossaryEntry>, entry: GlossaryEntry): void {
  if (!isValidGlossaryEntry(entry)) {
    return;
  }
  const term = entry.term.trim();
  const key = term.toLowerCase();
  byTerm.set(key, { term, definition: entry.definition });
}

function addGlossaryEntries(byTerm: Map<string, GlossaryEntry>, entries: GlossaryEntry[]): void {
  for (const entry of entries) {
    addGlossaryEntry(byTerm, entry);
  }
}

export function mergeGlossary(base: GlossaryEntry[] | undefined, exchanges: Exchange[]): GlossaryEntry[] {
  const byTerm = new Map<string, GlossaryEntry>();
  const baseEntries = base ?? [];
  addGlossaryEntries(byTerm, baseEntries);
  for (const exchange of exchanges) {
    const entries = exchange.glossary ?? [];
    addGlossaryEntries(byTerm, entries);
  }
  const values = byTerm.values();
  return Array.from(values);
}

function coalesce<T>(first: T | undefined, second: T | undefined, third?: T): T | undefined {
  if (first !== undefined) {
    return first;
  }
  if (second !== undefined) {
    return second;
  }
  return third;
}

function resolvePendingEndLine(answer: Answer, pending: Exchange, anchors: Anchors): number | undefined {
  if (answer.line !== undefined) {
    return answer.endLine;
  }
  return coalesce(pending.endLine, anchors.endLine);
}

function findPending(items: Exchange[]): Exchange | undefined {
  const reversed = [...items].reverse();
  return reversed.find((exchange) => exchange.isPending);
}

function matchesPendingKey(key: string, prefix: string, items: Exchange[]): boolean {
  if (!key.startsWith(prefix)) {
    return false;
  }
  return items.some((exchange) => exchange.isPending);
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
    const key = tourKey(sessionId, tourId);
    this.latestBySession.set(sessionId, key);
  }

  replace(exchanges: Exchange[]): void {
    this.clearTimers();
    const items = this.buffer(this.currentKey);
    items.length = 0;
    const { sessionId } = splitKey(this.currentKey);
    this.appendExchanges(items, exchanges, sessionId);
    this.schedulePending(items);
  }

  add(exchange: Exchange): void {
    const items = this.buffer(this.currentKey);
    this.dropOldest(items, 1);
    const { sessionId } = splitKey(this.currentKey);
    const next = this.withSessionIfMissing(exchange, sessionId);
    items.push(next);
    const added = items[items.length - 1];
    this.scheduleTimeout(added);
  }

  answer(answer: Answer, anchors: Anchors, sessionId?: string): Attached {
    if (sessionId === undefined) {
      return this.attachTo(this.currentKey, answer, anchors);
    }
    const key = this.keyForSession(sessionId);
    return this.attachTo(key, answer, anchors);
  }

  glossary(base: GlossaryEntry[] | undefined): GlossaryEntry[] {
    const items = this.buffer(this.currentKey);
    return mergeGlossary(base, items);
  }

  saved(): SavedExchange[] {
    const items = this.buffer(this.currentKey);
    return this.savedFrom(items);
  }

  savedFor(sessionId: string, tourId: string): SavedExchange[] {
    const key = tourKey(sessionId, tourId);
    const items = this.buffer(key);
    return this.savedFrom(items);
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

  private appendExchanges(items: Exchange[], exchanges: Exchange[], sessionId: string): void {
    const recent = exchanges.slice(-MAX_EXCHANGES);
    for (const exchange of recent) {
      const next = this.withSession(exchange, sessionId);
      items.push(next);
    }
  }

  private schedulePending(items: Exchange[]): void {
    for (const exchange of items) {
      if (exchange.isPending) {
        this.scheduleTimeout(exchange);
      }
    }
  }

  private withSession(exchange: Exchange, sessionId: string): Exchange {
    if (!sessionId) {
      return exchange;
    }
    const merged = { ...exchange, sessionId: exchange.sessionId ?? sessionId };
    return merged;
  }

  private withSessionIfMissing(exchange: Exchange, sessionId: string): Exchange {
    if (!sessionId) {
      return exchange;
    }
    if (exchange.sessionId) {
      return exchange;
    }
    const merged = { ...exchange, sessionId };
    return merged;
  }

  private attachTo(key: string, answer: Answer, anchors: Anchors): Attached {
    const items = this.buffer(key);
    const { sessionId, tourId } = splitKey(key);
    const pending = findPending(items);
    if (pending) {
      const update: PendingUpdate = { pending, answer, anchors, sessionId };
      this.updatePending(update);
      this.clearTimer(pending.id);
      return { exchange: pending, sessionId, tourId };
    }

    this.dropOldest(items, 1);
    const exchange = this.createExchange(answer, anchors, sessionId);
    items.push(exchange);
    return { exchange, sessionId, tourId };
  }

  private updatePending({ pending, answer, anchors, sessionId }: PendingUpdate): void {
    pending.answer = answer.text;
    pending.isPending = false;
    pending.isStale = false;
    pending.sessionId = coalesce(pending.sessionId, sessionId);
    pending.file = coalesce(answer.file, pending.file, anchors.file);
    pending.line = coalesce(answer.line, pending.line, anchors.line);
    pending.endLine = resolvePendingEndLine(answer, pending, anchors);
    pending.glossary = answer.glossary;
  }

  private createExchange(answer: Answer, anchors: Anchors, sessionId: string): Exchange {
    let endLine = anchors.endLine;
    if (answer.line !== undefined) {
      endLine = answer.endLine;
    }
    return {
      id: answer.id,
      sessionId,
      answer: answer.text,
      file: answer.file ?? anchors.file,
      line: answer.line ?? anchors.line,
      endLine,
      isPending: false,
      isStale: false,
      glossary: answer.glossary,
    };
  }

  private keyForSession(sessionId: string): string {
    const candidate = this.pendingKeyFor(sessionId);
    if (candidate !== undefined) {
      return candidate;
    }
    const latest = this.latestBySession.get(sessionId);
    if (latest !== undefined) {
      return latest;
    }
    return tourKey(sessionId, '');
  }

  private pendingKeyFor(sessionId: string): string | undefined {
    const prefix = `${sessionId}\u0000`;
    let candidate: string | undefined;
    for (const [key, items] of this.buffers) {
      if (matchesPendingKey(key, prefix, items)) {
        candidate = key;
      }
    }
    return candidate;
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
    const timer = setTimeout(() => {
      if (!exchange.isPending) {
        return;
      }
      exchange.isStale = true;
      this.timers.delete(exchange.id);
      this.onChange();
    }, ANSWER_TIMEOUT_MS);
    this.timers.set(exchange.id, timer);
  }

  private clearTimer(id: string): void {
    const timer = this.timers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(id);
    }
  }
}
