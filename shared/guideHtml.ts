import type { HistorySession } from './historyTypes';
import type { MascotMotion } from './html';
import { animatedMascot, escapeHtml, icon, mascot } from './html';
import type { ActivityView, CurrentStep, Exchange, GuideSection, GuideState, RecallState } from './model';
import { COMMANDS, sectionAt } from './model';
import type { BadgeId, PointsView, TierView, TopicStrength } from './pointsService';
import { BADGE_LABELS, pointsService } from './pointsService';
import type {
  ActivityNode,
  AnswerReward,
  CheckFeedback,
  Complexity,
  DiffLine,
  RecallRating,
  SqlClause,
} from './protocol';
import type { RecallView } from './recall';
import { RATING_LABELS } from './recall';
import { SQL_TERMS } from './sqlTerms';
import type { Profile } from './topics';
import { DEFAULT_QUIZ_SETTINGS, LEVELS, MAX_FOCUS_LENGTH, QUIZ_QUESTIONS, TOPICS } from './topics';

export type Markdown = (text: string) => Promise<string>;

const OPEN_CODE_MAX_LINES = 15;
const MERMAID_FENCE = /^[ \t]*(`{3,}|~{3,})[ \t]*mermaid[^\n]*\n([\s\S]*?)\n[ \t]*\1[ \t]*$/gm;
const ACTIVITY_ORDER_FLOW = 'order-flow';
const ACTIVITY_CLOZE = 'cloze';
const ACTIVITY_COST_CHECK = 'cost-check';
const ACTIVITY_WHAT_BREAKS = 'what-breaks';
const ACTIVITY_SQL_BUILD = 'sql-build';
const REWARD_MASCOT = 'reward-mascot';
const RESULT_MASCOT = 'result-mascot';
const FEEDBACK_MASCOT = 'feedback-mascot';
const QUIZ_COMPLETE_LABEL = 'Quiz complete';
const CLOZE_BLANK = 'cloze-blank';

const SQL_TERM_ENTRIES = SQL_TERMS.map((entry) => [entry.term, entry.definition] as const);
const SQL_TERM_DEFINITIONS = new Map(SQL_TERM_ENTRIES);

const FENCE_LANGUAGES: Record<string, string> = {
  typescriptreact: 'tsx',
  javascriptreact: 'jsx',
  shellscript: 'bash',
  jsonc: 'json',
  dockercompose: 'yaml',
};

type LevelOption = (typeof LEVELS)[number];
type TopicOption = (typeof TOPICS)[number];
type HistoryTour = HistorySession['tours'][number];
type TourState = NonNullable<GuideState['tour']>;
type SizedValue = { length: number };
type OutlineStep = { title: string; where: string };
type QuizResultCopy = { label: string; text: string };
type OrderFlowActivity = Extract<ActivityView, { kind: typeof ACTIVITY_ORDER_FLOW }>;
type ClozeActivity = Extract<ActivityView, { kind: typeof ACTIVITY_CLOZE }>;
type CostCheckActivity = Extract<ActivityView, { kind: typeof ACTIVITY_COST_CHECK }>;
type WhatBreaksActivity = Extract<ActivityView, { kind: typeof ACTIVITY_WHAT_BREAKS }>;
type SqlBuildActivity = Extract<ActivityView, { kind: typeof ACTIVITY_SQL_BUILD }>;
type ActivitySection = { body: string; actions: string; feedbackBlock: string };
type ActivityRenderContext = { md: Markdown; activity: ActivityView; index: number; rated: boolean; disabled: string };
type WhatBreaksRenderInput = {
  md: Markdown;
  activity: WhatBreaksActivity;
  index: number;
  rated: boolean;
  disabled: string;
};
type RenderStepInput = {
  md: Markdown;
  step: CurrentStep;
  index: number;
  total: number;
  question: string | undefined;
  intro: string;
  sections: GuideSection[];
};
type TourStepInput = { md: Markdown; state: GuideState; tour: TourState; intro: string };
type RenderStateContext = { md: Markdown; state: GuideState; history: HistoryView };
type CollapsibleInput = { kind: string; label: string; html: string; isOpen: boolean };
type RecallBodyParts = {
  resultCard: string;
  activities: string;
  items: string;
  coachButton: string;
  feedback: string;
  onResultPage: boolean;
};
type RenderStateArgs = [state: GuideState, history: HistoryView, view: ProfileView];

function openAttr(open: boolean): string {
  if (open) {
    return ' open';
  }
  return '';
}

function openValue(open: boolean): string {
  if (open) {
    return 'open';
  }
  return '';
}

function hiddenAttr(hidden: boolean): string {
  if (hidden) {
    return ' hidden';
  }
  return '';
}

function disabledValue(disabled: boolean): string {
  if (disabled) {
    return 'disabled';
  }
  return '';
}

function disabledSuffix(disabled: boolean): string {
  if (disabled) {
    return ' disabled';
  }
  return '';
}

function selectedClass(selected: boolean): string {
  if (selected) {
    return 'selected';
  }
  return '';
}

function currentClass(current: boolean): string {
  if (current) {
    return 'current';
  }
  return '';
}

function toggleOnClass(active: boolean): string {
  if (active) {
    return 'on';
  }
  return '';
}

function escapeOptional(text: string | undefined): string {
  if (!text) {
    return '';
  }
  return escapeHtml(text);
}

function lengthOf(value: SizedValue | undefined): number {
  if (value === undefined) {
    return 0;
  }
  return value.length;
}

function lineCount(code: string): number {
  const lines = code.split('\n');
  return lines.length;
}

function attemptCount(attempts: number | undefined): number {
  if (attempts === undefined) {
    return 0;
  }
  return attempts;
}

export type ProfileView = {
  profile: Profile | undefined;
  isOnboarding: boolean;
  isEditing: boolean;
  offerTelemetry?: boolean;
};

function mermaidBlock(match: RegExpMatchArray): Promise<string> {
  const source = escapeHtml(match[2]);
  return Promise.resolve(`<div class="mermaid-block"><pre class="mermaid-source">${source}</pre></div>`);
}

function matchStart(match: RegExpMatchArray): number {
  return match.index ?? 0;
}

async function renderRich(md: Markdown, text: string): Promise<string> {
  const parts: Promise<string>[] = [];
  let last = 0;
  for (const match of text.matchAll(MERMAID_FENCE)) {
    const before = text.slice(last, match.index);
    if (before.trim() !== '') {
      const rendered = md(before);
      parts.push(rendered);
    }
    const block = mermaidBlock(match);
    parts.push(block);
    const start = matchStart(match);
    last = start + match[0].length;
  }
  const rest = text.slice(last);
  if (rest.trim() !== '' || parts.length === 0) {
    const rendered = md(rest);
    parts.push(rendered);
  }
  const resolved = await Promise.all(parts);
  return resolved.join('');
}

function fence(code: string, language: string): string {
  const runs = code.match(/`+/g) ?? [];
  const lengths = runs.map((run) => run.length);
  const longestRun = Math.max(2, ...lengths);
  const ticks = '`'.repeat(longestRun + 1);
  const mappedLanguage = FENCE_LANGUAGES[language] ?? language;
  return `${ticks}${mappedLanguage}\n${code}\n${ticks}`;
}

const DIFF_SIGN: Record<DiffLine['kind'], string> = { add: '+', del: '-', context: ' ', gap: '⋯' };

function renderDiffLine(line: DiffLine): string {
  const sign = DIFF_SIGN[line.kind] ?? ' ';
  return `<span class="diff-line ${line.kind}"><span class="sign">${sign}</span><span class="text">${escapeHtml(line.text)}</span></span>`;
}

function renderDiff(diff: DiffLine[]): string {
  const lines = diff.map(renderDiffLine).join('');
  return `<pre class="diff"><code>${lines}</code></pre>`;
}

function callout(kind: string, label: string, html: string): string {
  if (!html) {
    return '';
  }
  return `<div class="callout ${kind}"><span class="label">${label}</span><div class="md">${html}</div></div>`;
}

function complexityChip(label: string, value: unknown): string {
  if (typeof value !== 'string') {
    return '';
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  const escaped = escapeHtml(trimmed);
  return `<span class="big-o"><span class="k">${label}</span><code>${escaped}</code></span>`;
}

async function complexityNote(md: Markdown, complexity: Complexity | undefined): Promise<string> {
  const note = complexity?.note;
  if (typeof note !== 'string') {
    return '';
  }
  if (note.trim() === '') {
    return '';
  }
  return renderRich(md, note);
}

function complexityNoteHtml(note: string): string {
  if (!note) {
    return '';
  }
  return `<div class="md">${note}</div>`;
}

async function renderComplexity(md: Markdown, complexity: Complexity | undefined): Promise<string> {
  const timeChip = complexityChip('Time', complexity?.time);
  const spaceChip = complexityChip('Space', complexity?.space);
  const chips = timeChip + spaceChip;
  if (!chips) {
    return '';
  }
  const note = await complexityNote(md, complexity);
  const noteHtml = complexityNoteHtml(note);
  return `<div class="callout complexity"><span class="label">Complexity</span><div class="big-os">${chips}</div>${noteHtml}</div>`;
}

function kindClass(section: GuideSection): string {
  return `kind-${section.kind}`;
}

function sectionCountHtml(section: GuideSection, position: number): string {
  if (section.count <= 1) {
    return '';
  }
  return `<span class="count">${position} of ${section.count}</span>`;
}

function sectionSummaryBlock(summary: string): string {
  if (!summary) {
    return '';
  }
  return `<div class="section-summary md">${summary}</div>`;
}

function sectionSummaryHtml(md: Markdown, section: GuideSection, isFirst: boolean): Promise<string> {
  if (!isFirst) {
    return Promise.resolve('');
  }
  if (!section.summary) {
    return Promise.resolve('');
  }
  return renderRich(md, section.summary);
}

async function renderSectionTag(md: Markdown, sections: GuideSection[], index: number): Promise<string> {
  const section = sectionAt(sections, index);
  if (!section) {
    return '';
  }
  const position = index - section.start + 1;
  const isFirst = position === 1;
  const summary = await sectionSummaryHtml(md, section, isFirst);
  const countHtml = sectionCountHtml(section, position);
  const summaryHtml = sectionSummaryBlock(summary);
  return `
    <div class="section-head ${kindClass(section)}">
      <div class="section-tag">
        <span class="dot"></span><span class="t">${escapeHtml(section.title)}</span>
        ${countHtml}
      </div>
      ${summaryHtml}
    </div>`;
}

function renderSectionMapItem(section: GuideSection): string {
  const kind = kindClass(section);
  const title = escapeHtml(section.title);
  return `
        <li><button class="section-chip ${kind}" data-goto="${section.start}">
          <span class="dot"></span><span class="t">${title}</span><span class="count">${section.count}</span>
        </button></li>`;
}

function renderSectionMap(sections: GuideSection[]): string {
  if (sections.length < 2) {
    return '';
  }
  const items = sections.map(renderSectionMapItem).join('');
  return `<div class="section-map"><span class="label">In this tour</span><ol>${items}</ol></div>`;
}

function progressSegment(section: GuideSection, index: number): string {
  const rawDone = index - section.start + 1;
  const boundedDone = Math.min(section.count, rawDone);
  const done = Math.max(0, boundedDone);
  const percent = Math.round((done / section.count) * 100);
  const kind = kindClass(section);
  const title = escapeHtml(section.title);
  return `<span class="segment ${kind}" style="flex: ${section.count}" title="${title}"><span style="width: ${percent}%"></span></span>`;
}

function renderProgress(sections: GuideSection[], index: number, total: number): string {
  if (sections.length < 2) {
    const percent = Math.round(((index + 1) / total) * 100);
    return `<div class="progress"><span style="width: ${percent}%"></span></div>`;
  }
  const segments = sections.map((section) => progressSegment(section, index)).join('');
  return `<div class="progress segmented">${segments}</div>`;
}

function renderOutlineItem(step: OutlineStep, index: number, currentIndex: number): string {
  const className = currentClass(index === currentIndex);
  const title = escapeHtml(step.title);
  const where = escapeHtml(step.where);
  return `
    <li class="${className}">
      <button class="step-link" data-goto="${index}">
        <span class="n">${index + 1}</span>
        <span class="t">${title}</span>
        <span class="w">${where}</span>
      </button>
    </li>`;
}

function isOutlineSectionCurrent(tour: TourState, section: GuideSection): boolean {
  if (tour.index < section.start) {
    return false;
  }
  return tour.index < section.start + section.count;
}

function renderOutlineSection(tour: TourState, section: GuideSection): string {
  const start = section.start;
  const count = section.count;
  const isCurrent = isOutlineSectionCurrent(tour, section);
  const sectionKind = kindClass(section);
  const className = currentClass(isCurrent);
  const steps = tour.steps.slice(start, start + count);
  const items = steps.map((step, offset) => renderOutlineItem(step, start + offset, tour.index)).join('');
  const title = escapeHtml(section.title);
  const countLabel = plural(count, 'step');
  return `
        <div class="outline-section ${sectionKind} ${className}">
          <button class="outline-heading" data-goto="${start}">
            <span class="dot"></span><span class="t">${title}</span><span class="count">${countLabel}</span>
          </button>
          <ol>${items}</ol>
        </div>`;
}

function renderOutline(tour: TourState): string {
  if (tour.sections.length === 0) {
    const items = tour.steps.map((step, i) => renderOutlineItem(step, i, tour.index)).join('');
    return `<section class="steps"><h4>All steps</h4><ol>${items}</ol></section>`;
  }
  const groups = tour.sections.map((section) => renderOutlineSection(tour, section)).join('');
  return `<section class="steps"><h4>Outline</h4>${groups}</section>`;
}

function lastQuestion(isLast: boolean, question: string | undefined): string | undefined {
  if (isLast) {
    return question;
  }
  return undefined;
}

function optionalRich(md: Markdown, text: string | undefined): Promise<string> {
  if (!text) {
    return Promise.resolve('');
  }
  return renderRich(md, text);
}

function renderQuickCheckOptional(md: Markdown, item: RecallView | undefined): Promise<string> {
  if (!item) {
    return Promise.resolve('');
  }
  return renderQuickCheck(md, item);
}

function stepNextLabel(index: number, total: number, sections: GuideSection[]): string {
  if (index === total - 1) {
    return 'Finish ✓';
  }
  const section = sectionAt(sections, index);
  const following = sectionAt(sections, index + 1);
  if (following && following !== section) {
    return `Next: ${escapeHtml(following.title)} →`;
  }
  return 'Next →';
}

function stepDiff(step: CurrentStep): DiffLine[] | undefined {
  const diff = step.diff;
  if (!Array.isArray(diff)) {
    return undefined;
  }
  if (diff.length === 0) {
    return undefined;
  }
  return diff;
}

function stepContentWeight(step: CurrentStep): number {
  const what = lengthOf(step.what);
  const explain = lengthOf(step.explain);
  const note = lengthOf(step.note);
  const diff = lengthOf(step.diff);
  const code = lineCount(step.code);
  return what + explain + note + diff * 40 + code * 40;
}

function stepIsLong(step: CurrentStep): boolean {
  if (lengthOf(step.explain) > 500) {
    return true;
  }
  if (stepContentWeight(step) > 1200) {
    return true;
  }
  if (lineCount(step.code) > 20) {
    return true;
  }
  return lengthOf(step.diff) > 20;
}

function renderRememberBlock(items: string[]): string {
  const listItems = items.map((item) => `<li>${item}</li>`).join('');
  return `<div class="remember"><span class="label">What to remember</span><ul>${listItems}</ul></div>`;
}

function rememberHtml(md: Markdown, step: CurrentStep): Promise<string> {
  const items = step.remember;
  if (!items || items.length === 0) {
    return Promise.resolve('');
  }
  const remembered = items.slice(0, 4);
  const rendered = remembered.map((item) => renderRich(md, item));
  return Promise.all(rendered).then(renderRememberBlock);
}

function renderExplainSection(explain: string, isLongStep: boolean): string {
  if (!explain) {
    return '';
  }
  const open = openAttr(!isLongStep);
  return `<details class="callout explain"${open}>
        <summary class="label">Under the hood</summary>
        <div class="md">${explain}</div>
      </details>`;
}

function diffIsOpen(isLongStep: boolean, diff: DiffLine[]): boolean {
  if (isLongStep) {
    return false;
  }
  return diff.length <= OPEN_CODE_MAX_LINES;
}

function renderDiffSection(diff: DiffLine[] | undefined, isLongStep: boolean): string {
  if (!diff) {
    return '';
  }
  const isOpen = diffIsOpen(isLongStep, diff);
  const open = openAttr(isOpen);
  const rendered = renderDiff(diff);
  return `<details class="code diff-view"${open}>
        <summary>Changes</summary>
        ${rendered}
      </details>`;
}

function codeSectionIsOpen(shortCode: boolean, diff: DiffLine[] | undefined, isLongStep: boolean): boolean {
  if (isLongStep) {
    return false;
  }
  if (diff) {
    return false;
  }
  return shortCode;
}

function renderStepCode(md: Markdown, step: CurrentStep): Promise<string> {
  const fenced = fence(step.code, step.language);
  return md(fenced);
}

async function renderStep(input: RenderStepInput): Promise<string> {
  const { md, step, index, total, question, intro, sections } = input;
  const isLast = index === total - 1;
  const nextLabel = stepNextLabel(index, total, sections);
  const diff = stepDiff(step);
  const isLongStep = stepIsLong(step);
  const rememberPromise = rememberHtml(md, step);
  const foodText = lastQuestion(isLast, question);
  const promises: Promise<string>[] = [
    renderSectionTag(md, sections, index),
    renderComplexity(md, step.complexity),
    renderRich(md, step.what),
    optionalRich(md, step.explain),
    optionalRich(md, step.note),
    optionalRich(md, step.why),
    optionalRich(md, step.take),
    optionalRich(md, step.learn),
    optionalRich(md, step.watch),
    rememberPromise,
    optionalRich(md, foodText),
    renderStepCode(md, step),
    renderQuickCheckOptional(md, step.quickCheck),
  ];
  const [sectionTag, complexity, what, explain, note, why, take, learn, watch, rememberValue, food, code, quick] =
    await Promise.all(promises);
  const isShortCode = lineCount(step.code) <= OPEN_CODE_MAX_LINES;
  const explainSection = renderExplainSection(explain, isLongStep);
  const diffSection = renderDiffSection(diff, isLongStep);
  const codeIsOpen = codeSectionIsOpen(isShortCode, diff, isLongStep);
  const codeOpen = openAttr(codeIsOpen);
  const backDisabled = disabledValue(index === 0);
  const title = escapeHtml(step.title);
  const where = escapeHtml(step.where);
  const noteHtml = callout('note', 'Note', note);
  const whyHtml = callout('why', 'Why it is here', why);
  const takeHtml = callout('take', 'My take', take);
  const learnHtml = callout('learn', 'Something worth learning', learn);
  const watchHtml = callout('watch', 'Watch out for this', watch);
  const foodHtml = callout('food', 'Food for thought', food);
  return `
    <section class="card step">
      ${intro}
      ${sectionTag}
      <h3>${title}</h3>
      <a href="#" class="where" data-action="reveal">${where}</a>
      <div class="md">${what}</div>
      ${explainSection}
      ${complexity}
      ${noteHtml}
      ${whyHtml}
      ${takeHtml}
      ${learnHtml}
      ${watchHtml}
      ${rememberValue}
      ${quick}
      ${diffSection}
      <details class="code"${codeOpen}>
        <summary>Code</summary>
        <div class="md">${code}</div>
      </details>
      <div class="nav">
        <button class="secondary" data-command="${COMMANDS.prev}" ${backDisabled}>← Back</button>
        <button class="primary" data-command="${COMMANDS.next}">${nextLabel}</button>
        <button class="ghost" data-command="${COMMANDS.end}">End tour</button>
      </div>
      ${foodHtml}
    </section>`;
}

function quickCheckLabel(item: RecallView): string {
  if (item.checked) {
    return 'Quick check · locked in';
  }
  return 'Quick check · try it now or in the quiz';
}

function quickCheckOpen(item: RecallView): boolean {
  if (item.checked === true) {
    return true;
  }
  return item.feedback !== undefined;
}

function quickCheckItem(item: RecallView): RecallView {
  return { ...item, code: undefined, step: undefined, where: undefined };
}

async function renderQuickCheck(md: Markdown, item: RecallView): Promise<string> {
  const isOpen = quickCheckOpen(item);
  const open = openAttr(isOpen);
  const label = quickCheckLabel(item);
  const cleaned = quickCheckItem(item);
  const rendered = await renderRecallItem(md, cleaned, 'quick');
  const id = escapeHtml(item.id);
  return `<details class="quick-check" data-key="quick-${id}"${open}>
      <summary class="label">${label}</summary>
      ${rendered}
    </details>`;
}

async function exchangeAnswer(md: Markdown, exchange: Exchange): Promise<string> {
  if (exchange.answer) {
    const rendered = await renderRich(md, exchange.answer);
    return `<div class="md">${rendered}</div>`;
  }
  if (exchange.isStale) {
    return '<p class="muted">Still waiting. Claude is answering in a background subagent; check again shortly.</p>';
  }
  return `<div class="answer-skeleton" role="status" aria-live="polite" aria-busy="true" aria-label="Braniac is thinking">
          <div class="skeleton-line"></div>
          <div class="skeleton-line medium"></div>
          <div class="skeleton-line short"></div>
        </div>`;
}

function exchangeLineLabel(line: number, endLine: number | undefined): string {
  if (endLine && endLine > line) {
    return `lines ${line}–${endLine}`;
  }
  return `line ${line}`;
}

function exchangeLink(exchange: Exchange): string {
  const file = exchange.file;
  const line = exchange.line;
  if (!file) {
    return '';
  }
  if (line === undefined) {
    return '';
  }
  const segments = file.split(/[\\/]/);
  const lastSegment = segments.pop();
  const name = lastSegment ?? file;
  const escapedName = escapeHtml(name);
  const label = exchangeLineLabel(line, exchange.endLine);
  const id = escapeHtml(exchange.id);
  return `<a href="#" class="where" data-action="revealExchange" data-id="${id}">${escapedName} · ${label}</a>`;
}

function exchangeQuestionHtml(exchange: Exchange): string {
  if (!exchange.question) {
    return '';
  }
  const question = escapeHtml(exchange.question);
  return `<div class="question">${question}</div>`;
}

async function renderExchange(md: Markdown, exchange: Exchange): Promise<string> {
  const answer = await exchangeAnswer(md, exchange);
  const where = exchangeLink(exchange);
  const question = exchangeQuestionHtml(exchange);
  return `
    <article class="exchange">
      ${question}
      <div class="answer">${answer}</div>
      ${where}
    </article>`;
}

function formatWhenOptions(isThisYear: boolean): Intl.DateTimeFormatOptions {
  if (isThisYear) {
    return { day: 'numeric', month: 'short' };
  }
  return { day: 'numeric', month: 'short', year: 'numeric' };
}

export function formatWhen(at: number, now = Date.now()): string {
  const date = new Date(at);
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const dayMs = 24 * 60 * 60 * 1000;
  if (at >= startOfToday.getTime()) {
    return `Today ${time}`;
  }
  if (at >= startOfToday.getTime() - dayMs) {
    return `Yesterday ${time}`;
  }
  const isThisYear = date.getFullYear() === new Date(now).getFullYear();
  const options = formatWhenOptions(isThisYear);
  const dateText = date.toLocaleDateString(undefined, options);
  return `${dateText} ${time}`;
}

export function plural(count: number, word: string): string {
  if (count === 1) {
    return `${count} ${word}`;
  }
  return `${count} ${word}s`;
}

export type HistoryScope = 'project' | 'all';

export const HISTORY_PAGE_SIZE = 5;

export type HistoryView = {
  scope: HistoryScope;
  sessions: HistorySession[];
  total: number;
  otherCount: number;
  page: number;
  pageCount: number;
  pageSize: number;
};

export function historyView(sessions: HistorySession[], scope: HistoryScope, page = 0): HistoryView {
  const inProject = sessions.filter((session) => session.isInProject);
  let scoped: HistorySession[];
  if (scope === 'all') {
    scoped = sessions;
  } else {
    scoped = inProject;
  }
  const pageSize = HISTORY_PAGE_SIZE;
  const pageTotal = Math.ceil(scoped.length / pageSize);
  const pageCount = Math.max(1, pageTotal);
  const truncated = Math.trunc(page);
  const normalized = truncated || 0;
  const boundedLow = Math.max(0, normalized);
  const current = Math.min(boundedLow, pageCount - 1);
  const start = current * pageSize;
  return {
    scope,
    sessions: scoped.slice(start, start + pageSize),
    total: scoped.length,
    otherCount: sessions.length - inProject.length,
    page: current,
    pageCount,
    pageSize,
  };
}

function renderScopeOption(view: HistoryView, scope: HistoryScope, label: string): string {
  const active = view.scope === scope;
  const className = toggleOnClass(active);
  return `<button class="${className}" data-action="historyScope" data-id="${scope}" aria-pressed="${active}">${label}</button>`;
}

function renderScopeToggle(view: HistoryView): string {
  const project = renderScopeOption(view, 'project', 'This project');
  const all = renderScopeOption(view, 'all', 'All projects');
  return `<div class="scope-toggle" role="group" aria-label="Which sessions to list">${project}${all}</div>`;
}

function renderHistoryPager(view: HistoryView): string {
  if (view.pageCount <= 1) {
    return '';
  }
  const from = view.page * view.pageSize + 1;
  const to = view.page * view.pageSize + view.sessions.length;
  const prevDisabled = disabledValue(view.page === 0);
  const nextDisabled = disabledValue(view.page >= view.pageCount - 1);
  return `<div class="history-pager" role="group" aria-label="Past session pages">
    <button class="secondary" data-action="historyPage" data-id="${view.page - 1}" ${prevDisabled}>← Previous</button>
    <span class="pager-label">${from}–${to} of ${view.total}</span>
    <button class="secondary" data-action="historyPage" data-id="${view.page + 1}" ${nextDisabled}>Next →</button>
  </div>`;
}

export const QUESTIONS_PAGE_SIZE = 5;

export type QuestionsView = {
  exchanges: Exchange[];
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
};

export function questionsView(exchanges: Exchange[], page = 0, sessionId?: string): QuestionsView {
  const questions = exchanges
    .filter(
      (exchange) =>
        exchange.question !== undefined &&
        exchange.question !== '' &&
        (sessionId === undefined || exchange.sessionId === undefined || exchange.sessionId === sessionId),
    )
    .reverse();
  const pageSize = QUESTIONS_PAGE_SIZE;
  const pageTotal = Math.ceil(questions.length / pageSize);
  const pageCount = Math.max(1, pageTotal);
  const truncated = Math.trunc(page);
  const normalized = truncated || 0;
  const boundedLow = Math.max(0, normalized);
  const current = Math.min(boundedLow, pageCount - 1);
  const start = current * pageSize;
  return {
    exchanges: questions.slice(start, start + pageSize),
    total: questions.length,
    page: current,
    pageCount,
    pageSize,
  };
}

function renderQuestionsPager(view: QuestionsView): string {
  if (view.pageCount <= 1) {
    return '';
  }
  const from = view.page * view.pageSize + 1;
  const to = view.page * view.pageSize + view.exchanges.length;
  const prevDisabled = disabledValue(view.page === 0);
  const nextDisabled = disabledValue(view.page >= view.pageCount - 1);
  return `<div class="qa-pager" role="group" aria-label="Question pages">
    <button class="secondary" data-action="questionsPage" data-id="${view.page - 1}" ${prevDisabled}>← Previous</button>
    <span class="pager-label">${from}–${to} of ${view.total}</span>
    <button class="secondary" data-action="questionsPage" data-id="${view.page + 1}" ${nextDisabled}>Next →</button>
  </div>`;
}

function historyChips(tour: HistoryTour): string {
  const stepCount = tour.stepCount;
  const stepLabel = plural(stepCount, 'step');
  const stepsIcon = icon('steps');
  const stepChip = `<span class="chip" title="${stepLabel}">${stepsIcon}${stepCount}</span>`;
  const chips = [stepChip];
  if (tour.questionCount > 0) {
    const questionCount = tour.questionCount;
    const questionLabel = plural(questionCount, 'question');
    const questionIcon = icon('question');
    const questionChip = `<span class="chip" title="${questionLabel}">${questionIcon}${questionCount}</span>`;
    chips.push(questionChip);
  }
  return chips.join('');
}

function sessionIsCurrent(session: HistorySession, current: TourState | undefined): boolean {
  if (!current) {
    return false;
  }
  if (current.sessionId !== session.sessionId) {
    return false;
  }
  const currentId = current.id;
  return session.tours.some((tour) => tour.id === currentId);
}

function tourIsCurrent(isCurrentSession: boolean, current: TourState | undefined, tour: HistoryTour): boolean {
  if (!isCurrentSession) {
    return false;
  }
  if (!current) {
    return false;
  }
  return current.id === tour.id;
}

function renderHistoryTour(tour: HistoryTour, sessionId: string, isCurrent: boolean): string {
  const className = currentClass(isCurrent);
  const chips = historyChips(tour);
  const title = escapeHtml(tour.title);
  const whenRaw = formatWhen(tour.createdAt);
  const when = escapeHtml(whenRaw);
  const id = escapeHtml(tour.id);
  const escapedSessionId = escapeHtml(sessionId);
  const playIcon = icon('play');
  return `
            <li class="${className}">
              <button class="history-link" data-replay="${id}" data-session="${escapedSessionId}" title="Replay this tour">
                <span class="play">${playIcon}</span>
                <span class="body">
                  <span class="t">${title}</span>
                  <span class="meta"><span class="when">${when}</span>${chips}</span>
                </span>
              </button>
            </li>`;
}

function historySessionIsOpen(isCurrentSession: boolean, current: TourState | undefined, index: number): boolean {
  if (isCurrentSession) {
    return true;
  }
  if (current !== undefined) {
    return false;
  }
  return index === 0;
}

function historySessionFolder(session: HistorySession): string {
  const folder = session.folder;
  if (!folder) {
    return '';
  }
  const cwd = session.cwd ?? folder;
  const title = escapeHtml(cwd);
  const iconHtml = icon('folder');
  const folderHtml = escapeHtml(folder);
  return `<span class="folder" title="${title}">${iconHtml}<span>${folderHtml}</span></span>`;
}

function renderHistorySession(session: HistorySession, index: number, current: TourState | undefined): string {
  const isCurrentSession = sessionIsCurrent(session, current);
  const tours = session.tours
    .map((tour) => {
      const tourCurrent = tourIsCurrent(isCurrentSession, current, tour);
      return renderHistoryTour(tour, session.sessionId, tourCurrent);
    })
    .join('');
  const isOpenByDefault = historySessionIsOpen(isCurrentSession, current, index);
  const open = openValue(isOpenByDefault);
  const folder = historySessionFolder(session);
  const key = escapeHtml(session.key);
  const title = escapeHtml(session.title);
  const whenRaw = formatWhen(session.updatedAt);
  const when = escapeHtml(whenRaw);
  const toursLabel = plural(session.tours.length, 'tour');
  const chevron = icon('chevron');
  return `
        <details class="history-session" data-key="session:${key}" ${open}>
          <summary>
            <span class="chev">${chevron}</span>
            <span class="body">
              <span class="t">${title}</span>
              ${folder}
              <span class="w">${when} · ${toursLabel}</span>
            </span>
          </summary>
          <ol class="history-tours">${tours}</ol>
        </details>`;
}

function historyVerb(count: number): string {
  if (count === 1) {
    return 'is';
  }
  return 'are';
}

function historyElsewhere(view: HistoryView): string {
  if (view.scope !== 'project') {
    return '';
  }
  if (view.otherCount <= 0) {
    return '';
  }
  const countLabel = plural(view.otherCount, 'session');
  const verb = historyVerb(view.otherCount);
  return ` ${countLabel} from other projects ${verb} under <strong>All projects</strong>.`;
}

function historyEmpty(view: HistoryView, elsewhere: string): string {
  if (view.scope === 'all') {
    return 'No past tours yet. Every tour Claude plays is kept here, so you can replay it later.';
  }
  const fallback = elsewhere || ' Every tour Claude plays here is kept, so you can replay it later.';
  return `No past tours for this project yet.${fallback}`;
}

function historyCountPill(count: number): string {
  if (!count) {
    return '';
  }
  return `<span class="count-pill">${count}</span>`;
}

function historyHeading(view: HistoryView): string {
  const historyIcon = icon('history');
  const countPill = historyCountPill(view.total);
  const refreshIcon = icon('refresh');
  return `
    <span class="heading-icon">${historyIcon}</span>
    <span class="heading-text">Past sessions</span>
    ${countPill}
    <button class="icon-button" data-action="refreshHistory" title="Refresh">${refreshIcon}</button>`;
}

function historyBody(view: HistoryView, sessions: string, empty: string): string {
  if (view.total) {
    const pager = renderHistoryPager(view);
    return `<div class="history-list">${sessions}</div>${pager}`;
  }
  const emptyMascot = mascot();
  return `<div class="history-empty"><span class="history-empty-mascot">${emptyMascot}</span><p>${empty}</p></div>`;
}

function renderHistory(view: HistoryView, state: GuideState): string {
  const current = state.tour;
  const sessions = view.sessions.map((session, index) => renderHistorySession(session, index, current)).join('');
  const elsewhere = historyElsewhere(view);
  const empty = historyEmpty(view, elsewhere);
  const body = historyBody(view, sessions, empty);
  const heading = historyHeading(view);
  const toggle = renderScopeToggle(view);
  const content = `${toggle}${body}`;
  if (current) {
    const chevron = icon('chevron');
    return `<details class="history" data-key="history"><summary class="panel-heading">${chevron}${heading}</summary>${content}</details>`;
  }
  return `<section class="history"><h4 class="panel-heading">${heading}</h4>${content}</section>`;
}

function renderPluginWarning(): string {
  return `
    <div class="plugin-state card warn when-missing" role="status">
      <span class="plugin-icon">${icon('plug')}</span>
      <span class="body">
        <span class="t">Braniac plugin is not installed in Claude Code</span>
        <span class="w">Tours and answers can't reach this sidebar without it.</span>
        <button class="primary" data-action="installPlugin">Install plugin</button>
      </span>
    </div>`;
}

function onboardingLevel(level: LevelOption, profile: Profile | undefined): string {
  const selected = profile?.level === level.id;
  const className = selectedClass(selected);
  const label = escapeHtml(level.label);
  const detail = escapeHtml(level.detail);
  return `
      <li><button class="level-option ${className}" data-ob-level="${level.id}" aria-pressed="${selected}">
        <span class="t">${label}</span>
        <span class="w">${detail}</span>
      </button></li>`;
}

function onboardingLevels(profile: Profile | undefined): string {
  return LEVELS.map((level) => onboardingLevel(level, profile)).join('');
}

function onboardingTopic(topic: TopicOption, picked: boolean): string {
  const className = selectedClass(picked);
  const label = escapeHtml(topic.label);
  const detail = escapeHtml(topic.detail);
  const checkIcon = icon('check');
  return `
      <li><button class="topic ${className}" data-ob-topic="${topic.id}" data-label="${label}" aria-pressed="${picked}">
        <span class="check">${checkIcon}</span>
        <span class="t">${label}</span>
        <span class="w">${detail}</span>
      </button></li>`;
}

function onboardingTopics(profile: Profile | undefined): string {
  const goals = profile?.goals.map((goal) => goal.id) ?? [];
  return TOPICS.map((topic) => {
    const picked = goals.includes(topic.id);
    return onboardingTopic(topic, picked);
  }).join('');
}

function onboardingCount(count: number, currentCount: number): string {
  const selected = currentCount === count;
  const className = selectedClass(selected);
  return `<button class="${className}" data-ob-quiz-count="${count}" aria-pressed="${selected}">${count}</button>`;
}

function onboardingCounts(quiz: Profile['quiz']): string {
  return QUIZ_QUESTIONS.map((count) => onboardingCount(count, quiz.questions)).join('');
}

function onboardingDots(isEditing: boolean): string {
  let steps: number[];
  if (isEditing) {
    steps = [1, 2, 3, 4];
  } else {
    steps = [0, 1, 2, 3, 4];
  }
  return steps.map((n) => `<span class="ob-dot" data-dot="${n}"></span>`).join('');
}

function onboardingSkip(isEditing: boolean): string {
  if (isEditing) {
    return '<button class="ghost" data-ob-cancel>Cancel</button>';
  }
  return '<button class="ghost" data-ob-skip>Skip for now</button>';
}

function onboardingPluginStep(isEditing: boolean, skip: string): string {
  if (isEditing) {
    return '';
  }
  const plugIcon = icon('plug');
  const checkIcon = icon('check');
  const warning = renderPluginWarning();
  return `
      <div class="ob-step" data-ob-step="0">
        <h4>Claude Code plugin</h4>
        <p class="muted-plain">Braniac's tours and answers are written by Claude Code, through the Braniac plugin.</p>
        <div class="plugin-state card when-checking">
          <span class="plugin-icon">${plugIcon}</span>
          <span class="body"><span class="t">Checking Claude Code…</span></span>
        </div>
        <div class="plugin-state card ok when-enabled">
          <span class="plugin-icon">${checkIcon}</span>
          <span class="body">
            <span class="t">Plugin installed and on</span>
            <span class="w">Ask Claude Code for a tour of your changes and it plays here.</span>
          </span>
        </div>
        ${warning}
        <div class="nav">
          <button class="primary" data-ob-nav="1">Next →</button>
          ${skip}
        </div>
      </div>`;
}

function onboardingTelemetry(offerTelemetry: boolean, isEditing: boolean): string {
  if (!offerTelemetry || isEditing) {
    return '';
  }
  return `
        <div class="ob-telemetry">
          <p class="muted-plain">Help improve Braniac. We use anonymous usage data to see which features people enjoy and what to improve next.</p>
          <ol class="level-list">
            <li><button class="level-option" data-ob-telemetry aria-pressed="false">
              <span class="t">Send anonymous usage data</span>
              <span class="w">Optional and off by default. We never send code, prompts, file names, or personal data, and you can turn it off any time.</span>
            </button></li>
          </ol>
        </div>`;
}

function onboardingFocus(profile: Profile | undefined): string {
  const focus = profile?.focus ?? '';
  return escapeHtml(focus);
}

function onboardingStepNumber(isEditing: boolean): number {
  if (isEditing) {
    return 1;
  }
  return 0;
}

function onboardingEyebrow(isEditing: boolean): string {
  if (isEditing) {
    return 'Edit your learning profile';
  }
  return 'Welcome to Braniac';
}

function onboardingBackButton(isEditing: boolean): string {
  if (isEditing) {
    return '';
  }
  return '<button class="secondary" data-ob-nav="0">← Back</button>';
}

function renderOnboarding(profile: Profile | undefined, isEditing: boolean, offerTelemetry = false): string {
  const quiz = profile?.quiz ?? DEFAULT_QUIZ_SETTINGS;
  const levels = onboardingLevels(profile);
  const topics = onboardingTopics(profile);
  const counts = onboardingCounts(quiz);
  const dots = onboardingDots(isEditing);
  const skip = onboardingSkip(isEditing);
  const pluginStep = onboardingPluginStep(isEditing, skip);
  const stepNumber = onboardingStepNumber(isEditing);
  const eyebrow = onboardingEyebrow(isEditing);
  const stepOneHidden = hiddenAttr(!isEditing);
  const backButton = onboardingBackButton(isEditing);
  const nextDisabled = disabledValue(!profile);
  const quizSelected = selectedClass(quiz.enabled);
  const quizHidden = hiddenAttr(!quiz.enabled);
  const focus = onboardingFocus(profile);
  const telemetry = onboardingTelemetry(offerTelemetry, isEditing);
  return `
    <section class="onboarding" data-step="${stepNumber}">
      <div class="ob-head">
        ${animatedMascot('ob-mascot', 'wave', { once: 'onboarding' })}
        <div class="eyebrow">${eyebrow} <span class="ob-dots">${dots}</span></div>
        <h2>What do you want to learn?</h2>
        <p class="muted-plain">Braniac uses this to decide which techniques to explain, how deep to go, and which terms to define.</p>
      </div>${pluginStep}
      <div class="ob-step" data-ob-step="1"${stepOneHidden}>
        <h4>1 · Your experience</h4>
        <ol class="level-list">${levels}</ol>
        <div class="nav">
          ${backButton}
          <button class="primary" data-ob-nav="2" ${nextDisabled}>Next →</button>
          ${skip}
        </div>
      </div>
      <div class="ob-step" data-ob-step="2" hidden>
        <h4>2 · Topics of interest</h4>
        <div class="ob-pick-head">
          <p class="muted-plain">Pick any topics you'd like Braniac to focus on. Click again to remove.</p>
          <button class="ghost" data-ob-all>Select all</button>
        </div>
        <ol class="topic-list">${topics}</ol>
        <div class="nav">
          <button class="secondary" data-ob-nav="1">← Back</button>
          <button class="primary" data-ob-nav="3">Next →</button>
        </div>
      </div>
      <div class="ob-step" data-ob-step="3" hidden>
        <h4>3 · The quiz</h4>
        <p class="muted-plain">After a tour, Braniac can ask you to recall what you learned. You choose whether it runs and how long it is.</p>
        <ol class="level-list">
          <li><button class="level-option ${quizSelected}" data-ob-quiz-toggle="enabled" aria-pressed="${quiz.enabled}">
            <span class="t">Quiz me after each tour</span>
            <span class="w">Free-recall questions and puzzles, checked by Braniac. Turn it off to finish tours without a quiz.</span>
          </button></li>
        </ol>
        <div class="ob-quiz-controls"${quizHidden}>
          <div class="ob-quiz-length">
            <span class="label">Questions per quiz</span>
            <div class="ob-count-toggle" role="group" aria-label="Questions per quiz">${counts}</div>
          </div>
        </div>
        <div class="nav">
          <button class="secondary" data-ob-nav="2">← Back</button>
          <button class="primary" data-ob-nav="4">Next →</button>
        </div>
      </div>
      <div class="ob-step" data-ob-step="4" hidden>
        <h4>4 · Anything specific?</h4>
        <textarea class="ob-focus" maxlength="${MAX_FOCUS_LENGTH}" rows="3" placeholder="Optional, e.g. &quot;Getting fluent in NestJS&quot; or &quot;Preparing for system design interviews&quot;">${focus}</textarea>
        <div class="ob-summary card">
          <span class="label">Your topics</span>
          <div class="ob-level"></div>
          <ul class="interest-chips ob-topics"></ul>
          <p class="muted ob-empty">No topics picked: Braniac teaches whatever the code needs.</p>
        </div>
        <p class="ob-quiz-summary muted"></p>
        ${telemetry}
        <p class="ob-error mermaid-error" hidden>Pick at least one topic or describe what you want to learn.</p>
        <div class="nav">
          <button class="secondary" data-ob-nav="3">← Back</button>
          <button class="primary" data-ob-save>Save</button>
        </div>
      </div>
    </section>`;
}

function activityKindLabel(activity: ActivityView): string {
  switch (activity.kind) {
    case ACTIVITY_ORDER_FLOW:
      return 'Puzzle · put it in order';
    case ACTIVITY_CLOZE:
      return 'Puzzle · fill the gap';
    case ACTIVITY_COST_CHECK:
      return 'Puzzle · cost check';
    case ACTIVITY_WHAT_BREAKS:
      return 'What breaks?';
    case ACTIVITY_SQL_BUILD:
      return 'Build the query';
  }
}

function renderStepLink(step: number | undefined): string {
  if (step === undefined) {
    return '';
  }
  return `<button type="button" class="link-button recall-step" data-action="revealStep" data-reveal-step="${step}" title="Go back to the tour step where this answer can be found">← Back to step ${step + 1}</button>`;
}

function signed(points: number): string {
  if (points > 0) {
    return `+${points}`;
  }
  return String(points);
}

function cellLabel(points: number): string {
  if (Math.abs(points) === 1) {
    return 'brain cell';
  }
  return 'brain cells';
}

function answerRewardPointsChip(points: number): string {
  if (points <= 0) {
    return '';
  }
  const signedPoints = signed(points);
  const label = cellLabel(points);
  return `<span class="reward-points positive">${signedPoints} ${label}</span>`;
}

function answerRewardMascot(reward: AnswerReward, key: string): string {
  if (reward.mood === 'happy') {
    const once = `reward:${key}:${reward.text}`;
    return animatedMascot(REWARD_MASCOT, 'celebrate', { once });
  }
  return animatedMascot(REWARD_MASCOT, 'droop', { mood: 'sad' });
}

function renderAnswerReward(reward: AnswerReward | undefined, key: string): string {
  if (!reward) {
    return '';
  }
  const points = pointsService.floor(reward.points);
  const pointsChip = answerRewardPointsChip(points);
  const mascotHtml = answerRewardMascot(reward, key);
  const copy = escapeHtml(reward.text);
  return `<div class="answer-reward ${reward.mood}" aria-live="polite">
    ${mascotHtml}
    <span class="reward-copy">${copy}</span>
    ${pointsChip}
  </div>`;
}

function renderRewardBar(reward: NonNullable<RecallState['reward']>): string {
  const total = pointsService.floor(reward.total);
  const earnedRaw = pointsService.floor(reward.earned);
  const earned = signed(earnedRaw);
  return `<div class="reward-bar">
    <span class="reward-total">${total} brain cells</span>
    <span class="reward-earned">${earned} this quiz</span>
    <span class="reward-count">${reward.correct}/${reward.totalItems} correct</span>
  </div>`;
}

function renderBadges(badges: BadgeId[]): string {
  if (badges.length === 0) {
    return '';
  }
  return `<div class="reward-badges">${badges
    .map((badge) => `<span class="reward-badge">${escapeHtml(BADGE_LABELS[badge])}</span>`)
    .join('')}</div>`;
}

function tierMilestone(tier: TierView): string {
  if (!tier.next) {
    return 'Keep going.';
  }
  const remaining = tier.next.remaining;
  const label = cellLabel(remaining);
  const escapedLabel = escapeHtml(tier.next.label);
  return `${remaining} ${label} to ${escapedLabel}`;
}

function renderTierProgress(next: NonNullable<TierView['next']>, milestone: string): string {
  const percent = Math.round(next.progress * 100);
  const label = escapeHtml(milestone);
  return `<div class="points-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" aria-label="${label}"><span style="width: ${percent}%"></span></div>`;
}

function renderTier(tier: TierView): string {
  const milestone = tierMilestone(tier);
  const parts = [
    `<div class="points-tier">
      <span class="tier-chip tier-${tier.id}">${escapeHtml(tier.label)}</span>
      <span class="points-next">${milestone}</span>
    </div>`,
  ];
  if (tier.next) {
    const progressBar = renderTierProgress(tier.next, milestone);
    parts.push(progressBar);
  }
  const description = escapeHtml(tier.description);
  parts.push(`<p class="muted-plain points-tier-note">${description}</p>`);
  return parts.join('');
}

function retentionText(retention: NonNullable<PointsView['retention']>): string {
  const reviewed = retention.reviewed;
  if (retention.kept === 0) {
    return `Nothing kept yet · 0 of ${reviewed} reviewed.`;
  }
  if (retention.kept === retention.reviewed) {
    return `You've kept everything you reviewed · ${reviewed} of ${reviewed}.`;
  }
  const percent = Math.round(retention.ratio * 100);
  return `You've kept ${percent}% of what you reviewed · ${retention.kept} of ${reviewed}.`;
}

function renderRetention(points: PointsView): string {
  const retention = points.retention;
  if (!retention) {
    return '';
  }
  const text = retentionText(retention);
  return `<p class="points-stat">${text}</p>`;
}

function renderTopics(points: PointsView): string {
  let topics: TopicStrength[] = points.topics ?? [];
  if (topics.length === 0 && points.topic) {
    topics = [points.topic];
  }
  if (topics.length === 0) {
    return '';
  }
  const chips = topics
    .map((topic) => {
      const label = escapeHtml(topic.label);
      return `<span class="topic-chip"><span class="topic-chip-label">${label}</span><span class="topic-chip-kept">${topic.kept}/${topic.reviewed} kept</span></span>`;
    })
    .join('');
  return `<div class="points-topics"><span class="points-topics-title">Mastery</span>${chips}</div>`;
}

function pointsWeek(points: PointsView): string {
  const weekPoints = pointsService.floor(points.week);
  if (weekPoints === 0) {
    return '';
  }
  const signedPoints = signed(weekPoints);
  const label = cellLabel(weekPoints);
  return ` · ${signedPoints} ${label} in the last 7 days`;
}

function pointsQuizWord(quizzes: number): string {
  if (quizzes === 1) {
    return 'quiz';
  }
  return 'quizzes';
}

function pointsSummary(points: PointsView): string {
  if (points.quizzes === 0) {
    return 'Finish a quiz to start your count.';
  }
  const week = pointsWeek(points);
  const word = pointsQuizWord(points.quizzes);
  return `${points.quizzes} ${word} finished${week}`;
}

function pointsSummaryHtml(summary: string): string {
  if (!summary) {
    return '';
  }
  return `<p class="muted-plain">${summary}</p>`;
}

function renderPointsCard(points: PointsView | undefined): string {
  if (!points) {
    return '';
  }
  const tier = points.tier ?? pointsService.tierFor(points.total);
  const summary = pointsSummary(points);
  const summaryHtml = pointsSummaryHtml(summary);
  const total = pointsService.floor(points.total);
  const cells = cellLabel(total);
  const tierHtml = renderTier(tier);
  const retentionHtml = renderRetention(points);
  const topicHtml = renderTopics(points);
  const badgesHtml = renderBadges(points.badges);
  return `<section class="card points-card tier-${tier.id}">
    <div class="points-head">
      <span class="points-mascot">${mascot()}<span class="points-neurons" aria-hidden="true"></span></span>
      <div class="points-copy">
        <div class="eyebrow">Your brain cells</div>
        <div class="points-total">${total} ${cells}</div>
      </div>
    </div>
    ${tierHtml}
    ${summaryHtml}
    ${retentionHtml}
    ${topicHtml}
    ${badgesHtml}
  </section>`;
}

function quizResultCopy(reward: NonNullable<RecallState['reward']>): QuizResultCopy {
  const questions = plural(reward.totalItems, 'question');
  const earned = pointsService.floor(reward.earned);
  if (earned > 0) {
    const signedPoints = signed(earned);
    const cells = cellLabel(earned);
    return {
      label: QUIZ_COMPLETE_LABEL,
      text: `You answered all ${questions} and earned ${signedPoints} ${cells}.`,
    };
  }
  return {
    label: QUIZ_COMPLETE_LABEL,
    text: `You answered all ${questions}. The ones you missed are marked, and the next tour starts fresh.`,
  };
}

function renderQuizComplete(reward: NonNullable<RecallState['reward']>): string {
  const copy = quizResultCopy(reward);
  const total = pointsService.floor(reward.total);
  const once = `result:${reward.quizzes}:${total}`;
  const mascotHtml = animatedMascot(RESULT_MASCOT, 'celebrate', { once });
  const totalCells = cellLabel(total);
  const quizWord = pointsQuizWord(reward.quizzes);
  const badgesHtml = renderBadges(reward.badges);
  return `<div class="quiz-result complete" role="status">
    ${mascotHtml}
    <div class="result-body">
      <span class="label">${copy.label}</span>
      <p>${copy.text}</p>
      <p class="muted-plain">${total} ${totalCells} total · ${reward.quizzes} ${quizWord} finished</p>
      ${badgesHtml}
    </div>
  </div>`;
}

function renderQuizSkipped(reward: NonNullable<RecallState['reward']>): string {
  const total = pointsService.floor(reward.total);
  const questions = plural(reward.totalItems, 'question');
  const once = `skipped:${reward.totalItems}:${total}`;
  const mascotHtml = animatedMascot(RESULT_MASCOT, 'wave', { once });
  const totalCells = cellLabel(total);
  return `<div class="quiz-result skipped" role="status">
    ${mascotHtml}
    <div class="result-body">
      <span class="label">Quiz skipped</span>
      <p>You skipped the ${questions}. Your next tour starts fresh.</p>
      <p class="muted-plain">${total} ${totalCells} total</p>
    </div>
  </div>`;
}

function activityAnswerAttr(activity: ActivityView): string {
  if (activity.kind === ACTIVITY_ORDER_FLOW) {
    const payload = activity.payload;
    return payload.answer.join(',');
  }
  if (activity.kind === ACTIVITY_CLOZE) {
    return activity.payload.answer;
  }
  if (activity.kind === ACTIVITY_COST_CHECK) {
    return JSON.stringify(activity.payload.answer);
  }
  return '';
}

function lastRatingHtml(rating: RecallRating | undefined): string {
  if (!rating) {
    return '';
  }
  const label = RATING_LABELS[rating];
  const escaped = escapeHtml(label);
  return `<span class="recall-last">Last time: ${escaped}</span>`;
}

function activityWhereHtml(activity: ActivityView, stepLink: string): string {
  if (!activity.where && !stepLink) {
    return '';
  }
  const whereText = escapeOptional(activity.where);
  return `<div class="recall-where">${whereText}${stepLink}</div>`;
}

function isMissedCloze(activity: ActivityView, rated: boolean, rating: RecallRating): boolean {
  if (!rated) {
    return false;
  }
  if (rating !== 'missed') {
    return false;
  }
  return activity.kind === ACTIVITY_CLOZE;
}

function activityStatusText(activity: ActivityView, rated: boolean): string {
  const rating = activity.lastRating;
  if (!rating) {
    return '';
  }
  if (isMissedCloze(activity, rated, rating)) {
    return `The answer is ${activity.payload.answer}.`;
  }
  return RATING_LABELS[rating];
}

function nodeEntry(node: ActivityNode): [string, string] {
  return [node.id, node.label];
}

function orderFlowItem(id: string, labels: Map<string, string>, disabled: string): string {
  const rawLabel = labels.get(id) ?? id;
  const label = escapeHtml(rawLabel);
  const escapedId = escapeHtml(id);
  return `
          <li class="order-item" data-node-id="${escapedId}">
            <span class="order-move">
              <button type="button" class="icon-button" data-order-up aria-label="Move up"${disabled}>↑</button>
              <button type="button" class="icon-button" data-order-down aria-label="Move down"${disabled}>↓</button>
            </span>
            <span class="order-label">${label}</span>
          </li>`;
}

function orderFlowBody(activity: OrderFlowActivity, disabled: string): string {
  const payload = activity.payload;
  const entries = payload.nodes.map(nodeEntry);
  const labels = new Map(entries);
  const items = payload.start.map((id) => orderFlowItem(id, labels, disabled)).join('');
  const answerText = payload.answer.join(',');
  const answer = escapeHtml(answerText);
  const startText = payload.start.join(',');
  const start = escapeHtml(startText);
  return `
      <p class="activity-hint">Put the steps back in order. Use the arrows; there is no drag.</p>
      <ol class="order-list" data-answer="${answer}" data-start="${start}">${items}</ol>`;
}

function orderFlowActions(disabled: string): string {
  return `
      <button class="secondary" data-activity-check${disabled}>Check order</button>
      <button class="ghost" data-order-reset${disabled}>Reset</button>`;
}

function clozeFilled(activity: ClozeActivity): string | undefined {
  if (activity.checked !== true) {
    return undefined;
  }
  if (!activity.lastAnswer) {
    return undefined;
  }
  return activity.lastAnswer;
}

function clozeBlankClass(activity: ClozeActivity, filled: string | undefined): string {
  if (!filled) {
    return CLOZE_BLANK;
  }
  if (activity.lastRating === 'missed') {
    return 'cloze-blank wrong';
  }
  return CLOZE_BLANK;
}

function clozeCodeHtml(activity: ClozeActivity, filled: string | undefined): string {
  const code = activity.payload.code;
  const parts = code.split('___');
  if (parts.length !== 2) {
    return escapeHtml(code);
  }
  const blankClass = clozeBlankClass(activity, filled);
  let filledHtml = '?';
  if (filled) {
    filledHtml = escapeHtml(filled);
  }
  const before = escapeHtml(parts[0]);
  const after = escapeHtml(parts[1]);
  return `${before}<span class="${blankClass}" data-cloze-blank>${filledHtml}</span>${after}`;
}

function clozeOptionButton(option: string, disabled: string): string {
  const escaped = escapeHtml(option);
  return `<button type="button" class="secondary" data-cloze-option="${escaped}"${disabled}>${escaped}</button>`;
}

function clozeOptionsHtml(activity: ClozeActivity, disabled: string): string {
  const payload = activity.payload;
  const options = payload.options;
  if (options && options.length > 0) {
    const buttons = options.map((option) => clozeOptionButton(option, disabled)).join('');
    return `<div class="cloze-options">${buttons}</div>`;
  }
  const draftKey = escapeHtml(activity.recallId);
  return `
        <div class="cloze-row">
          <input class="activity-input" data-draft-key="${draftKey}" placeholder="Fill the gap" autocomplete="off" spellcheck="false"${disabled}>
          <button class="secondary" data-activity-check${disabled}>Check</button>
        </div>`;
}

function clozeBody(activity: ClozeActivity, disabled: string): string {
  const filled = clozeFilled(activity);
  const code = clozeCodeHtml(activity, filled);
  const options = clozeOptionsHtml(activity, disabled);
  return `<pre class="activity-code"><code>${code}</code></pre>${options}`;
}

function costOption(option: string): string {
  const escaped = escapeHtml(option);
  return `<option value="${escaped}">${escaped}</option>`;
}

function costChoices(options: string[]): string {
  const rendered = options.map(costOption).join('');
  return `<option value="">Choose…</option>${rendered}`;
}

function costBody(activity: CostCheckActivity, disabled: string): string {
  const payload = activity.payload;
  const code = escapeHtml(payload.code);
  const recallId = escapeHtml(activity.recallId);
  const timeChoices = costChoices(payload.timeOptions);
  const spaceChoices = costChoices(payload.spaceOptions);
  return `
      <pre class="activity-code"><code>${code}</code></pre>
      <div class="cost-grid">
        <label class="activity-field">Time complexity
          <select class="activity-select" data-cost="time" data-draft-key="${recallId}:time"${disabled}>${timeChoices}</select>
        </label>
        <label class="activity-field">Space complexity
          <select class="activity-select" data-cost="space" data-draft-key="${recallId}:space"${disabled}>${spaceChoices}</select>
        </label>
      </div>`;
}

function costActions(disabled: string): string {
  return `<button class="secondary" data-activity-check${disabled}>Check</button>`;
}

function whatBreaksActions(feedback: CheckFeedback | undefined, rated: boolean): string {
  if (rated) {
    return '';
  }
  const checking = feedback?.pending === true;
  const checkDisabled = disabledSuffix(checking);
  const label = checkLabel(feedback);
  return `<button class="secondary" data-activity-check-ai${checkDisabled}>${label}</button>`;
}

function whatBreaksSelfRate(feedback: CheckFeedback | undefined, rated: boolean): string {
  if (rated) {
    return '';
  }
  return renderSelfRate(feedback, 0);
}

async function renderWhatBreaksSection(input: WhatBreaksRenderInput): Promise<ActivitySection> {
  const { md, activity, index, rated, disabled } = input;
  const change = await renderRich(md, activity.payload.change);
  const feedback = activity.feedback;
  const feedbackHtml = await renderCheckFeedback(md, feedback);
  const selfRate = whatBreaksSelfRate(feedback, rated);
  const feedbackBlock = `${feedbackHtml}${selfRate}`;
  const code = escapeHtml(activity.payload.code);
  const recallId = escapeHtml(activity.recallId);
  const body = `
      <div class="activity-change md">${change}</div>
      <pre class="activity-code"><code>${code}</code></pre>
      <label class="recall-label" for="activity-answer-${index}">What happens?</label>
      <textarea class="activity-input recall-answer" id="activity-answer-${index}" data-draft-key="${recallId}" rows="2" placeholder="Write your answer, then check it with Braniac."${disabled}></textarea>`;
  const actions = whatBreaksActions(feedback, rated);
  return { body, actions, feedbackBlock };
}

type SqlClauseRowContext = { disabled: string };
type SqlClauseOptionsInput = { options: string[]; clause: SqlClause; context: SqlClauseRowContext; solved: boolean };
type SqlClauseRowInput = { clause: SqlClause; index: number; context: SqlClauseRowContext; solved: boolean };
type SqlKeywordStepInput = { clause: SqlClause; index: number; disabled: string; hidden: boolean };

function sqlKeywordSpanHtml(term: string): string {
  const termEsc = escapeHtml(term);
  const definition = SQL_TERM_DEFINITIONS.get(term) ?? '';
  const definitionEsc = escapeHtml(definition);
  return `<span class="term sql-keyword" data-term="${termEsc}" data-definition="${definitionEsc}" tabindex="0">${termEsc}</span>`;
}

function sqlKeywordChoiceHtml(term: string, disabled: string): string {
  const termEsc = escapeHtml(term);
  const definition = SQL_TERM_DEFINITIONS.get(term) ?? '';
  const definitionEsc = escapeHtml(definition);
  return `<button type="button" class="secondary sql-keyword-choice term" data-sql-keyword="${termEsc}" data-term="${termEsc}" data-definition="${definitionEsc}"${disabled}>${termEsc}</button>`;
}

function sqlOptionClass(option: string, answer: string, solved: boolean): string {
  if (solved && option === answer) {
    return 'secondary correct';
  }
  return 'secondary';
}

function sqlOptionDisabled(solved: boolean, disabled: string): string {
  if (solved) {
    return ' disabled';
  }
  return disabled;
}

function sqlVisibleOptions(options: string[], answer: string, solved: boolean): string[] {
  if (!solved) {
    return options;
  }
  return options.filter((option) => option === answer);
}

function sqlClauseOptionsHtml(input: SqlClauseOptionsInput): string {
  const { options, clause, context, solved } = input;
  const answer = clause.answer ?? '';
  const visible = sqlVisibleOptions(options, answer, solved);
  const buttons = visible
    .map((option) => {
      const className = sqlOptionClass(option, answer, solved);
      const disabled = sqlOptionDisabled(solved, context.disabled);
      const optionEsc = escapeHtml(option);
      return `<button type="button" class="${className}" data-sql-option="${optionEsc}"${disabled}>${optionEsc}</button>`;
    })
    .join('');
  return `<div class="sql-clause-options">${buttons}</div>`;
}

function sqlClauseAnswerAttr(clause: SqlClause): string {
  if (!clause.answer) {
    return '';
  }
  return ` data-sql-answer="${escapeHtml(clause.answer)}"`;
}

function sqlClauseRowClass(solved: boolean): string {
  if (solved) {
    return 'sql-clause solved';
  }
  return 'sql-clause';
}

function sqlClauseRow(input: SqlClauseRowInput): string {
  const { clause, index, context, solved } = input;
  const termEsc = escapeHtml(clause.term);
  const options = clause.options ?? [];
  const rowClass = sqlClauseRowClass(solved);
  const answerAttr = sqlClauseAnswerAttr(clause);
  const keyword = sqlKeywordSpanHtml(clause.term);
  if (options.length === 0) {
    return `
      <li class="${rowClass}" data-sql-term="${termEsc}" data-sql-index="${index}"${answerAttr}>
        ${keyword}
        <span class="sql-clause-status" aria-live="polite"></span>
      </li>`;
  }
  const optionsHtml = sqlClauseOptionsHtml({ options, clause, context, solved });
  return `
      <li class="${rowClass}" data-sql-term="${termEsc}" data-sql-index="${index}"${answerAttr}>
        ${keyword}
        ${optionsHtml}
        <span class="sql-clause-status" aria-live="polite"></span>
      </li>`;
}

function sqlKeywordChoices(clause: SqlClause): string[] {
  const provided = clause.keywordOptions ?? [];
  if (provided.length > 0) {
    return provided;
  }
  return [clause.term];
}

function sqlKeywordStep(input: SqlKeywordStepInput): string {
  const { clause, index, disabled, hidden } = input;
  const terms = sqlKeywordChoices(clause);
  const buttons = terms.map((term) => sqlKeywordChoiceHtml(term, disabled)).join('');
  return `
    <div class="sql-step" data-sql-step="${index}"${hiddenAttr(hidden)}>
      <div class="sql-keyword-options" role="group" aria-label="Pick the next clause keyword">${buttons}</div>
      <span class="sql-keyword-status" aria-live="polite"></span>
    </div>`;
}

function sqlClauseTemplate(clause: SqlClause, index: number, context: SqlClauseRowContext): string {
  const row = sqlClauseRow({ clause, index, context, solved: false });
  return `<template class="sql-clause-template" data-sql-template="${index}">${row}</template>`;
}

function sqlCheckActions(feedback: CheckFeedback | undefined, rated: boolean, hasClauses: boolean): string {
  if (rated) {
    return '';
  }
  const checking = feedback?.pending === true;
  const checkDisabled = disabledSuffix(checking);
  const label = checkLabel(feedback);
  const hidden = hiddenAttr(hasClauses);
  return `<button class="secondary sql-check-btn" data-activity-check-ai${hidden}${checkDisabled}>${label}</button>`;
}

function sqlBuilderHtml(clauses: SqlClause[], context: SqlClauseRowContext, rated: boolean): string {
  if (rated) {
    const rows = clauses.map((clause, index) => sqlClauseRow({ clause, index, context, solved: true })).join('');
    return `
    <div class="sql-builder">
      <ol class="sql-clauses">${rows}</ol>
    </div>`;
  }
  const steps = clauses
    .map((clause, index) => sqlKeywordStep({ clause, index, disabled: context.disabled, hidden: index !== 0 }))
    .join('');
  const templates = clauses.map((clause, index) => sqlClauseTemplate(clause, index, context)).join('');
  return `
    <div class="sql-builder">
      <ol class="sql-clauses"></ol>
      <div class="sql-steps">${steps}</div>
      ${templates}
    </div>`;
}

function sqlSchemaHtml(schema: SqlBuildActivity['payload']['schema']): string {
  if (!schema || schema.length === 0) {
    return '';
  }
  const rows = schema
    .map(
      (table) =>
        `<tr><th>${escapeHtml(table.table)}</th><td>${table.columns.map((column) => escapeHtml(column)).join(', ')}</td></tr>`,
    )
    .join('');
  return `<details class="sql-schema"><summary>Tables</summary><table><tbody>${rows}</tbody></table></details>`;
}

function sqlBuildBody(activity: SqlBuildActivity, index: number, disabled: string): string {
  const payload = activity.payload;
  const recallId = escapeHtml(activity.recallId);
  const schema = sqlSchemaHtml(payload.schema);
  const freeHidden = hiddenAttr(payload.clauses.length > 0);
  const freeInput = `
      <div class="sql-free"${freeHidden}>
        ${schema}
        <label class="recall-label" for="sql-answer-${index}">Your query</label>
        <textarea class="sql-free-input activity-input" id="sql-answer-${index}" data-draft-key="${recallId}:sql:free" rows="5" placeholder="Write the query, then check it with Braniac." autocomplete="off" spellcheck="false"${disabled}></textarea>
      </div>`;
  if (payload.clauses.length === 0) {
    return freeInput;
  }
  const context: SqlClauseRowContext = { disabled };
  const rated = disabled !== '';
  const builder = sqlBuilderHtml(payload.clauses, context, rated);
  return `
    <div class="sql-mode-toggle" role="group" aria-label="How to build the query">
      <button type="button" class="sql-mode-btn on" data-sql-mode="clauses"${disabled}>Clause by clause</button>
      <button type="button" class="sql-mode-btn" data-sql-mode="free"${disabled}>Free build</button>
    </div>
    ${builder}
    <pre class="sql-preview"><code class="language-sql"></code></pre>
    ${freeInput}`;
}

type SqlBuildRenderInput = {
  md: Markdown;
  activity: SqlBuildActivity;
  index: number;
  rated: boolean;
  disabled: string;
};

async function renderSqlBuildSection(input: SqlBuildRenderInput): Promise<ActivitySection> {
  const { activity, index, rated, disabled } = input;
  const feedback = activity.feedback;
  const feedbackHtml = await renderCheckFeedback(input.md, feedback);
  const selfRate = whatBreaksSelfRate(feedback, rated);
  const feedbackBlock = `${feedbackHtml}${selfRate}`;
  const modelHidden = hiddenAttr(!rated);
  const model = `
      <div class="sql-model"${modelHidden}>
        <span class="label">Model query</span>
        <pre class="activity-code"><code class="language-sql">${escapeHtml(activity.payload.answer)}</code></pre>
      </div>`;
  const body = `
      ${sqlBuildBody(activity, index, disabled)}
      ${model}`;
  const { clauses } = activity.payload;
  const hasClauses = clauses.length > 0;
  const actions = sqlCheckActions(feedback, rated, hasClauses);
  return { body, actions, feedbackBlock };
}

async function renderActivitySection(context: ActivityRenderContext): Promise<ActivitySection> {
  const { md, activity, index, rated, disabled } = context;
  if (activity.kind === ACTIVITY_ORDER_FLOW) {
    const body = orderFlowBody(activity, disabled);
    const actions = orderFlowActions(disabled);
    return { body, actions, feedbackBlock: '' };
  }
  if (activity.kind === ACTIVITY_CLOZE) {
    const body = clozeBody(activity, disabled);
    return { body, actions: '', feedbackBlock: '' };
  }
  if (activity.kind === ACTIVITY_COST_CHECK) {
    const body = costBody(activity, disabled);
    const actions = costActions(disabled);
    return { body, actions, feedbackBlock: '' };
  }
  if (activity.kind === ACTIVITY_SQL_BUILD) {
    return renderSqlBuildSection({ md, activity, index, rated, disabled });
  }
  const whatBreaksInput: WhatBreaksRenderInput = { md, activity, index, rated, disabled };
  return renderWhatBreaksSection(whatBreaksInput);
}

function activityActionsBlock(actions: string): string {
  if (!actions) {
    return '';
  }
  return `<div class="activity-actions">${actions}</div>`;
}

async function renderActivity(md: Markdown, activity: ActivityView, index: number): Promise<string> {
  const [prompt, explain] = await Promise.all([renderRich(md, activity.prompt), renderRich(md, activity.explain)]);
  const rated = activity.checked === true;
  const disabled = disabledSuffix(rated);
  const answerAttr = activityAnswerAttr(activity);
  const last = lastRatingHtml(activity.lastRating);
  const stepLink = renderStepLink(activity.step);
  const where = activityWhereHtml(activity, stepLink);
  const statusText = activityStatusText(activity, rated);
  const sectionInput: ActivityRenderContext = { md, activity, index, rated, disabled };
  const section = await renderActivitySection(sectionInput);
  const body = section.body;
  const actionsHtml = activityActionsBlock(section.actions);
  const feedbackBlock = section.feedbackBlock;
  const rewardHtml = renderAnswerReward(activity.reward, activity.recallId);
  const explainHidden = hiddenAttr(!rated);
  const kindRaw = activityKindLabel(activity);
  const kindLabel = escapeHtml(kindRaw);
  const activityId = escapeHtml(activity.id);
  const recallId = escapeHtml(activity.recallId);
  const kindAttr = escapeHtml(activity.kind);
  const answer = escapeHtml(answerAttr);
  const attempts = attemptCount(activity.attempts);
  const ratingAttr = escapeOptional(activity.lastRating);
  const concept = escapeOptional(activity.concept);
  const statusHtml = escapeHtml(statusText);
  return `
    <article class="activity-item" data-activity-id="${activityId}" data-recall-id="${recallId}" data-kind="${kindAttr}" data-answer="${answer}" data-attempts="${attempts}" data-rated="${rated}" data-rating="${ratingAttr}" data-concept="${concept}">
      <div class="activity-eyebrow">
        <span class="activity-kind">${kindLabel}</span>
        ${last}
      </div>
      <div class="recall-q md">${prompt}</div>
      ${where}
      ${body}
      ${actionsHtml}
      ${feedbackBlock}
      ${rewardHtml}
      <div class="activity-status" aria-live="polite">${statusHtml}</div>
      <div class="activity-explain"${explainHidden}>
        <span class="label">Why</span>
        <div class="md">${explain}</div>
      </div>
    </article>`;
}

function checkLabel(feedback: CheckFeedback | undefined): string {
  if (feedback?.pending) {
    return 'Checking...';
  }
  if (feedback?.text) {
    return 'Check again';
  }
  return 'Check answer';
}

function feedbackLabel(feedback: CheckFeedback | undefined): string {
  if (feedback?.stale) {
    return 'No reply yet';
  }
  if (feedback?.verdict === 'close') {
    return 'Nearly there';
  }
  return 'Braniac';
}

function feedbackNodOnce(feedback: CheckFeedback): string {
  const text = feedback.text ?? '';
  return `nod:${text.slice(0, 80)}`;
}

function feedbackIdleMascot(feedback: CheckFeedback): string {
  if (feedback.verdict === 'correct') {
    return animatedMascot(FEEDBACK_MASCOT, 'idle');
  }
  return animatedMascot(FEEDBACK_MASCOT, 'look');
}

function feedbackMascot(feedback: CheckFeedback | undefined): string {
  if (!feedback) {
    return '';
  }
  if (feedback.pending) {
    return animatedMascot(FEEDBACK_MASCOT, 'think');
  }
  if (feedback.stale) {
    return animatedMascot(FEEDBACK_MASCOT, 'sleepy');
  }
  if (feedback.verdict === 'close') {
    const once = feedbackNodOnce(feedback);
    return animatedMascot(FEEDBACK_MASCOT, 'nod', { once });
  }
  return feedbackIdleMascot(feedback);
}

function feedbackVerdict(feedback: CheckFeedback | undefined): string {
  if (feedback?.stale) {
    return 'stale';
  }
  if (feedback?.verdict) {
    return feedback.verdict;
  }
  return '';
}

function feedbackVerdictClass(verdict: string): string {
  if (!verdict) {
    return '';
  }
  return ` ${verdict}`;
}

function feedbackBodyText(feedback: CheckFeedback | undefined, text: string): string {
  if (feedback?.pending) {
    return 'Reading your answer...';
  }
  return text;
}

async function renderCheckFeedback(md: Markdown, feedback: CheckFeedback | undefined): Promise<string> {
  const rawText = feedback?.text;
  let text = '';
  if (rawText) {
    text = await renderRich(md, rawText);
  }
  const verdict = feedbackVerdict(feedback);
  const verdictClass = feedbackVerdictClass(verdict);
  const hidden = hiddenAttr(!feedback);
  const mascotHtml = feedbackMascot(feedback);
  const labelText = feedbackLabel(feedback);
  const label = `${mascotHtml}${labelText}`;
  const bodyText = feedbackBodyText(feedback, text);
  return `
      <div class="activity-feedback${verdictClass}" aria-live="polite"${hidden}>
        <span class="label">${label}</span>
        <div class="md">${bodyText}</div>
      </div>`;
}

function shouldShowSelfRate(feedback: CheckFeedback | undefined, tries: number): boolean {
  if (feedback?.pending) {
    return false;
  }
  if (feedback?.stale) {
    return true;
  }
  return tries >= 3;
}

function renderSelfRate(feedback: CheckFeedback | undefined, tries: number): string {
  if (!shouldShowSelfRate(feedback, tries)) {
    return '';
  }
  return `<div class="self-rate">
        <button class="ghost" data-reveal-model>Show model answer</button>
        <span class="self-rate-choices" hidden>
          <span class="muted-plain">Did you have it?</span>
          <button class="secondary" data-self-rate="shaky">I had it</button>
          <button class="ghost" data-self-rate="missed">Not yet</button>
        </span>
      </div>`;
}

function recallCodeWhere(where: string | undefined): string {
  if (!where) {
    return '';
  }
  const escaped = escapeHtml(where);
  return ` · ${escaped}`;
}

function recallCodeDetails(codeText: string, where: string | undefined, stepLink: string): string {
  const whereLabel = recallCodeWhere(where);
  const code = escapeHtml(codeText);
  return `<details class="recall-code"><summary>Code${whereLabel}</summary><pre><code>${code}</code></pre></details>${stepLink}`;
}

function hasRecallWhere(item: RecallView): boolean {
  if (item.where) {
    return true;
  }
  return item.step !== undefined;
}

function recallContextHtml(item: RecallView, stepLink: string): string {
  const code = item.code;
  if (code) {
    return recallCodeDetails(code, item.where, stepLink);
  }
  if (!hasRecallWhere(item)) {
    return '';
  }
  const where = escapeOptional(item.where);
  return `<div class="recall-where">${where}${stepLink}</div>`;
}

function recallStatusHtml(item: RecallView): string {
  if (item.answeredEarly) {
    return '<span class="recall-last">Answered during the tour</span>';
  }
  return lastRatingHtml(item.lastRating);
}

function recallWhyHtml(why: string): string {
  if (!why) {
    return '';
  }
  return `<div class="recall-why"><span class="label">Why it matters</span><div class="md">${why}</div></div>`;
}

function recallCheckButton(checked: boolean, feedback: CheckFeedback | undefined): string {
  if (checked) {
    return '';
  }
  const checking = feedback?.pending === true;
  const disabled = disabledSuffix(checking);
  const label = checkLabel(feedback);
  return `<div class="activity-actions"><button class="secondary" data-recall-check-ai${disabled}>${label}</button></div>`;
}

function recallHintHtml(hint: string): string {
  if (!hint) {
    return '';
  }
  return `<details class="recall-hint"><summary>Hint</summary><div class="md">${hint}</div></details>`;
}

function recallRatingAttr(checked: boolean, item: RecallView): string {
  if (!checked) {
    return '';
  }
  const rating = item.lastRating;
  if (!rating) {
    return '';
  }
  return escapeHtml(rating);
}

function recallSelfRate(feedback: CheckFeedback | undefined, item: RecallView, checked: boolean): string {
  if (checked) {
    return '';
  }
  const tries = attemptCount(item.tries);
  return renderSelfRate(feedback, tries);
}

async function renderRecallItem(md: Markdown, item: RecallView, index: number | string): Promise<string> {
  const [question, hint, answer, why] = await Promise.all([
    renderRich(md, item.question),
    optionalRich(md, item.hint),
    renderRich(md, item.answer),
    optionalRich(md, item.why),
  ]);
  const id = `recall-answer-${index}`;
  const checked = item.checked === true;
  const feedback = item.feedback;
  const stepLink = renderStepLink(item.step);
  const context = recallContextHtml(item, stepLink);
  const status = recallStatusHtml(item);
  const whyBlock = recallWhyHtml(why);
  const checkButton = recallCheckButton(checked, feedback);
  const hintHtml = recallHintHtml(hint);
  const feedbackHtml = await renderCheckFeedback(md, feedback);
  const selfRate = recallSelfRate(feedback, item, checked);
  const rewardHtml = renderAnswerReward(item.reward, item.id);
  const attempts = attemptCount(item.attempts);
  const ratingAttr = recallRatingAttr(checked, item);
  const concept = escapeOptional(item.concept);
  const escapedId = escapeHtml(item.id);
  const textareaDisabled = disabledSuffix(checked);
  const modelHidden = hiddenAttr(!checked);
  return `
    <article class="recall-item" data-recall-id="${escapedId}" data-attempts="${attempts}" data-rated="${checked}" data-rating="${ratingAttr}" data-concept="${concept}">
      <div class="recall-q md">${question}</div>
      ${status}
      ${whyBlock}
      ${context}
      <label class="recall-label" for="${id}">Your answer</label>
      <textarea class="recall-answer" id="${id}" data-draft-key="${escapedId}" rows="2" placeholder="Write your answer, then check it with Braniac."${textareaDisabled}></textarea>
      ${hintHtml}
      ${checkButton}
      ${feedbackHtml}
      ${selfRate}
      ${rewardHtml}
      <div class="activity-status" aria-live="polite"></div>
      <div class="recall-model"${modelHidden}>
        <span class="label">Model answer</span>
        <div class="md">${answer}</div>
      </div>
    </article>`;
}

function feedbackMood(pending: boolean): MascotMotion {
  if (pending) {
    return 'think';
  }
  return 'idle';
}

async function recallFeedbackHtml(md: Markdown, recall: RecallState): Promise<string> {
  const feedback = recall.feedback;
  if (!feedback) {
    return '';
  }
  const mood = feedbackMood(feedback.pending);
  const mascotHtml = animatedMascot(FEEDBACK_MASCOT, mood);
  const text = feedback.text ?? 'Reading your answers...';
  const rendered = await renderRich(md, text);
  return `<div class="recall-coach" aria-live="polite">
        <span class="label">${mascotHtml}Braniac</span>
        <div class="md">${rendered}</div>
      </div>`;
}

function recallCoachButton(feedback: RecallState['feedback']): string {
  if (feedback) {
    return '';
  }
  return '<div class="recall-coach-actions"><button class="secondary" data-recall-coach hidden>Ask Braniac about my answers</button></div>';
}

function recallResultCard(reward: RecallState['reward']): string {
  if (!reward) {
    return '';
  }
  if (reward.completed) {
    return renderQuizComplete(reward);
  }
  if (reward.skipped) {
    return renderQuizSkipped(reward);
  }
  return '';
}

function isRecallResultPage(recall: RecallState, resultCard: string): boolean {
  if (recall.result !== true) {
    return false;
  }
  return resultCard !== '';
}

function recallCompleted(reward: RecallState['reward']): boolean {
  if (!reward) {
    return false;
  }
  return reward.completed;
}

function recallQuizNav(completed: boolean): string {
  if (completed) {
    return `<button class="secondary" data-action="closeRecall">Back to the tour</button><button class="primary" data-action="showQuizResult">Complete Tour</button>`;
  }
  return `<button class="secondary" data-action="closeRecall">Back to the tour</button><button class="ghost" data-action="skipQuiz">Skip quiz</button>`;
}

function recallResultNav(completed: boolean): string {
  if (completed) {
    return `<button class="secondary" data-action="closeRecall">Back to the tour</button><button class="primary" data-command="${COMMANDS.end}">Complete Tour</button>`;
  }
  return `<button class="secondary" data-action="closeRecall">Back to the tour</button><button class="primary" data-command="${COMMANDS.end}">End tour</button>`;
}

function recallGoalHtml(goal: string | undefined): string {
  if (!goal) {
    return '';
  }
  const escaped = escapeHtml(goal);
  return `<p class="recall-goal">Towards: ${escaped}</p>`;
}

function recallHeading(onResultPage: boolean, hasActivities: boolean): string {
  if (onResultPage) {
    return 'Your result';
  }
  if (hasActivities) {
    return 'Lock in what you read';
  }
  return 'What do you remember?';
}

function recallSubtitleText(hasActivities: boolean): string {
  if (hasActivities) {
    return 'Work through the puzzles, then write your answers and check them with Braniac. The code is still there if you need it.';
  }
  return 'Write your answers, then check them with Braniac. The code is still there if you need it.';
}

function recallSubtitle(onResultPage: boolean, hasActivities: boolean): string {
  if (onResultPage) {
    return '';
  }
  const text = recallSubtitleText(hasActivities);
  return `<p class="muted-plain">${text}</p>`;
}

function recallTitleHtml(title: string | undefined): string {
  if (!title) {
    return '';
  }
  const escaped = escapeHtml(title);
  return `<p class="recall-from">${escaped}</p>`;
}

function recallRewardBar(reward: RecallState['reward']): string {
  if (!reward) {
    return '';
  }
  return renderRewardBar(reward);
}

function recallNav(onResultPage: boolean, resultNav: string, quizNav: string): string {
  if (onResultPage) {
    return resultNav;
  }
  return quizNav;
}

function recallBody(parts: RecallBodyParts): string {
  const { resultCard, activities, items, coachButton, feedback, onResultPage } = parts;
  if (onResultPage) {
    return `${resultCard}${coachButton}${feedback}`;
  }
  return `${activities}${items}<div class="recall-summary" aria-live="polite"></div>${coachButton}${feedback}`;
}

async function renderRecall(md: Markdown, recall: RecallState): Promise<string> {
  const activityList = recall.activities ?? [];
  const activityPromises = activityList.map((activity, index) => renderActivity(md, activity, index));
  const activities = await Promise.all(activityPromises);
  const itemPromises = recall.items.map((item, index) => renderRecallItem(md, item, index));
  const items = await Promise.all(itemPromises);
  const feedback = await recallFeedbackHtml(md, recall);
  const coachButton = recallCoachButton(recall.feedback);
  const hasActivities = activities.length > 0;
  const reward = recall.reward;
  const resultCard = recallResultCard(reward);
  const onResultPage = isRecallResultPage(recall, resultCard);
  const completed = recallCompleted(reward);
  const quizNav = recallQuizNav(completed);
  const resultNav = recallResultNav(completed);
  const goal = recallGoalHtml(recall.goal);
  const activitiesHtml = activities.join('');
  const itemsHtml = items.join('');
  const bodyParts: RecallBodyParts = {
    resultCard,
    activities: activitiesHtml,
    items: itemsHtml,
    coachButton,
    feedback,
    onResultPage,
  };
  const body = recallBody(bodyParts);
  const heading = recallHeading(onResultPage, hasActivities);
  const subtitle = recallSubtitle(onResultPage, hasActivities);
  const titleHtml = recallTitleHtml(recall.title);
  const rewardHtml = recallRewardBar(reward);
  const nav = recallNav(onResultPage, resultNav, quizNav);
  return `
    <section class="card recall">
      <div class="recall-head">
        <div class="eyebrow">Lock it in</div>
        <h2>${heading}</h2>
        ${subtitle}
        ${titleHtml}
        ${goal}
        ${rewardHtml}
      </div>
      ${body}
      <div class="nav">${nav}</div>
    </section>`;
}

function renderTourSkeleton(): string {
  return `<section class="card step tour-skeleton" aria-busy="true" aria-live="polite">
      <p class="skeleton-label">${animatedMascot('skeleton-mascot', 'think')}Updating the tour to match your edit…</p>
      <div class="skeleton-line short"></div>
      <div class="skeleton-line"></div>
      <div class="skeleton-code"><span></span><span></span><span></span><span></span></div>
      <div class="skeleton-line"></div>
      <div class="skeleton-line medium"></div>
    </section>`;
}

async function tourOverviewHtml(md: Markdown, tour: TourState): Promise<string> {
  if (!tour.overview) {
    return '';
  }
  const rendered = await renderRich(md, tour.overview);
  return `<div class="overview md">${rendered}</div>`;
}

async function tourBenefitHtml(md: Markdown, tour: TourState): Promise<string> {
  if (!tour.benefit) {
    return '';
  }
  return renderRich(md, tour.benefit);
}

function renderCollapsible(input: CollapsibleInput): string {
  const { kind, label, html, isOpen } = input;
  if (!html) {
    return '';
  }
  const open = openValue(isOpen);
  return `<details class="callout ${kind}" ${open}><summary class="label">${label}</summary><div class="md">${html}</div></details>`;
}

function tourIntroHtml(tour: TourState, overview: string, benefit: string): string {
  if (tour.index !== 0) {
    return '';
  }
  const title = escapeHtml(tour.title);
  const benefitBlock = renderCollapsible({
    kind: 'benefit',
    label: "Why it's worth it",
    html: benefit,
    isOpen: false,
  });
  const sectionMap = renderSectionMap(tour.sections);
  return `<div class="intro">
          <h2>${title}</h2>
          ${overview}
          ${benefitBlock}
          ${sectionMap}
        </div>`;
}

function tourReplayBadge(tour: TourState): string {
  if (!tour.isReplay) {
    return '';
  }
  const whenRaw = formatWhen(tour.createdAt);
  const when = escapeHtml(whenRaw);
  return `<span class="badge">Replay · ${when}</span> `;
}

function tourCounter(tour: TourState): string {
  const counter = `Step ${tour.index + 1} of ${tour.total}`;
  if (tour.index === 0) {
    return counter;
  }
  const title = escapeHtml(tour.title);
  return `${counter} · ${title}`;
}

function tourHeaderHtml(tour: TourState): string {
  const badge = tourReplayBadge(tour);
  const counter = tourCounter(tour);
  const progress = renderProgress(tour.sections, tour.index, tour.total);
  return `
      <header class="tour">
        <div class="eyebrow">${badge}${counter}</div>
        ${progress}
      </header>`;
}

function tourQueueNotice(state: GuideState): string {
  const queued = state.queued ?? [];
  if (queued.length === 0) {
    return '';
  }
  const titles = queued.map((queuedTour) => escapeHtml(queuedTour.title)).join(', ');
  const count = plural(queued.length, 'tour');
  const playIcon = icon('play');
  return `<div class="queue-notice">${playIcon}<span>${count} queued: ${titles} will play next.</span></div>`;
}

async function renderCurrentTourSection(input: TourStepInput): Promise<string> {
  const { md, state, tour, intro } = input;
  const current = tour.current;
  if (current && !state.refreshing) {
    const stepInput: RenderStepInput = {
      md,
      step: current,
      index: tour.index,
      total: tour.total,
      question: tour.question,
      intro,
      sections: tour.sections,
    };
    return renderStep(stepInput);
  }
  if (state.refreshing) {
    return renderTourSkeleton();
  }
  if (!intro) {
    return '';
  }
  return `<section class="card step">${intro}</section>`;
}

async function tourParts(context: RenderStateContext, tour: TourState): Promise<string[]> {
  const { md, state } = context;
  const overviewPromise = tourOverviewHtml(md, tour);
  const benefitPromise = tourBenefitHtml(md, tour);
  const overviewAndBenefit = await Promise.all([overviewPromise, benefitPromise]);
  const [overview, benefit] = overviewAndBenefit;
  const intro = tourIntroHtml(tour, overview, benefit);
  const header = tourHeaderHtml(tour);
  const queue = tourQueueNotice(state);
  const currentInput: TourStepInput = { md, state, tour, intro };
  const currentSection = await renderCurrentTourSection(currentInput);
  return [header, queue, currentSection];
}

function emptyTourParts(state: GuideState, history: HistoryView): string[] {
  const emptyMascot = animatedMascot('empty-mascot', 'look');
  const section = `
      <section class="empty">
        ${emptyMascot}
        <h2>No tour running</h2>
        <p>Ask Claude Code for a change and I'll walk you through what shipped.</p>
        <p class="empty-hint">Run <code>/braniac:tour</code> to start a tour now.</p>
      </section>`;
  const points = renderPointsCard(state.points);
  const historyHtml = renderHistory(history, state);
  return [section, points, historyHtml];
}

async function mainContentParts(context: RenderStateContext): Promise<string[]> {
  const { md, state, history } = context;
  const recall = state.recall;
  if (recall?.active) {
    const rendered = await renderRecall(md, recall);
    return [rendered];
  }
  const tour = state.tour;
  if (tour) {
    return tourParts(context, tour);
  }
  return emptyTourParts(state, history);
}

function qaSessionId(state: GuideState): string | undefined {
  const tour = state.tour;
  if (!tour) {
    return undefined;
  }
  return tour.sessionId;
}

function questionsPage(state: GuideState): number {
  return state.questionsPage ?? 0;
}

function visibleExchanges(state: GuideState, sessionId: string): Exchange[] {
  return state.exchanges.filter((exchange) => exchange.sessionId === undefined || exchange.sessionId === sessionId);
}

function questionUpdates(visible: Exchange[]): Exchange[] {
  const reversed = [...visible].reverse();
  return reversed.filter((exchange) => !exchange.question && exchange.answer);
}

async function qaParts(context: RenderStateContext): Promise<string[]> {
  const { md, state } = context;
  const sessionId = qaSessionId(state);
  if (sessionId === undefined) {
    return [];
  }
  if (state.exchanges.length === 0) {
    return [];
  }
  const visible = visibleExchanges(state, sessionId);
  const page = questionsPage(state);
  const questions = questionsView(visible, page, sessionId);
  const updates = questionUpdates(visible);
  const parts: string[] = [];
  if (questions.total > 0) {
    const exchangePromises = questions.exchanges.map((exchange) => renderExchange(md, exchange));
    const exchanges = await Promise.all(exchangePromises);
    const joined = exchanges.join('');
    const pager = renderQuestionsPager(questions);
    parts.push(`<section class="qa"><h4>Questions</h4>${joined}${pager}</section>`);
  }
  if (updates.length > 0) {
    const exchangePromises = updates.map((exchange) => renderExchange(md, exchange));
    const exchanges = await Promise.all(exchangePromises);
    const joined = exchanges.join('');
    parts.push(`<section class="qa updates"><h4>Updates from Claude</h4>${joined}</section>`);
  }
  return parts;
}

function tourSidebarParts(state: GuideState, history: HistoryView): string[] {
  const tour = state.tour;
  const recall = state.recall;
  if (!tour) {
    return [];
  }
  if (recall?.active) {
    return [];
  }
  const outline = renderOutline(tour);
  const historyHtml = renderHistory(history, state);
  return [outline, historyHtml];
}

export async function renderState(md: Markdown, ...args: RenderStateArgs): Promise<string> {
  const [state, history, view] = args;
  if (view.isOnboarding || view.isEditing) {
    const onboarding = renderOnboarding(view.profile, view.isEditing, view.offerTelemetry);
    return onboarding;
  }
  const warning = renderPluginWarning();
  const parts: string[] = [`<div class="plugin-warning">${warning}</div>`];
  const context: RenderStateContext = { md, state, history };
  const mainParts = await mainContentParts(context);
  parts.push(...mainParts);
  const qa = await qaParts(context);
  parts.push(...qa);
  const sidebar = tourSidebarParts(state, history);
  parts.push(...sidebar);
  return parts.join('');
}

export type { PageOptions } from './guidePage';
export { diagramPageHtml, guidePageHtml } from './guidePage';
export { escapeHtml } from './html';
