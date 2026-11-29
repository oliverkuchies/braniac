import type { Answer, GlossaryEntry, SavedExchange } from './protocol';
import type { Exchange } from './model';

const ANSWER_TIMEOUT_MS = 120_000;
const MAX_EXCHANGES = 20;

type Anchors = { file?: string; line?: number; endLine?: number };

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
  private items: Exchange[] = [];
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(private readonly onChange: () => void) {}

  get all(): Exchange[] {
    return this.items;
  }

  replace(exchanges: Exchange[]): void {
    this.clearTimers();
    this.items = exchanges.slice(-MAX_EXCHANGES);
    for (const exchange of this.items) {
      if (exchange.isPending) {
        this.scheduleTimeout(exchange);
      }
    }
  }

  clearTimers(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }

  add(exchange: Exchange): void {
    this.dropOldest(1);
    this.items.push(exchange);
    this.scheduleTimeout(exchange);
  }

  answer(answer: Answer, anchors: Anchors): Exchange {
    const pending = [...this.items].reverse().find((exchange) => exchange.isPending);
    const file = answer.file ?? pending?.file ?? anchors.file;
    const line = answer.line ?? pending?.line ?? anchors.line;
    const endLine = answer.line !== undefined ? answer.endLine : (pending?.endLine ?? anchors.endLine);

    if (pending) {
      pending.answer = answer.text;
      pending.isPending = false;
      pending.isStale = false;
      pending.file = file;
      pending.line = line;
      pending.endLine = endLine;
      pending.glossary = answer.glossary;
      this.clearTimer(pending.id);
      return pending;
    }

    this.dropOldest(1);
    const exchange: Exchange = {
      id: answer.id,
      answer: answer.text,
      file,
      line,
      endLine,
      isPending: false,
      isStale: false,
      glossary: answer.glossary,
    };
    this.items.push(exchange);
    return exchange;
  }

  glossary(base: GlossaryEntry[] | undefined): GlossaryEntry[] {
    return mergeGlossary(base, this.items);
  }

  saved(): SavedExchange[] {
    return this.items.map((exchange) => ({
      id: exchange.id,
      question: exchange.question,
      answer: exchange.answer,
      file: exchange.file,
      line: exchange.line,
      endLine: exchange.endLine,
      glossary: exchange.glossary,
    }));
  }

  dispose(): void {
    this.clearTimers();
  }

  private dropOldest(count: number): void {
    while (this.items.length + count > MAX_EXCHANGES) {
      const removed = this.items.shift();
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
