import type { AnswerReward, CheckFeedback, Complexity, DiffLine } from './protocol';
import { animatedMascot, escapeHtml, icon, mascot } from './html';
import type { HistorySession } from './historyTypes';
import { COMMANDS, sectionAt } from './model';
import { RATING_LABELS } from './recall';
import type { RecallView } from './recall';
import { BADGE_LABELS, pointsService } from './pointsService';
import type { BadgeId, PointsView, TierView } from './pointsService';
import type {
  CurrentStep,
  Exchange,
  GuideSection,
  GuideState,
  ActivityView,
  RecallState,
} from './model';
import { DEFAULT_QUIZ_SETTINGS, LEVELS, MAX_FOCUS_LENGTH, QUIZ_QUESTIONS, TOPICS } from './topics';
import type { Profile } from './topics';

export type Markdown = (text: string) => Promise<string>;

const OPEN_CODE_MAX_LINES = 15;
const MERMAID_FENCE = /^[ \t]*(`{3,}|~{3,})[ \t]*mermaid[^\n]*\n([\s\S]*?)\n[ \t]*\1[ \t]*$/gm;

const FENCE_LANGUAGES: Record<string, string> = {
  typescriptreact: 'tsx',
  javascriptreact: 'jsx',
  shellscript: 'bash',
  jsonc: 'json',
  dockercompose: 'yaml',
};

export type ProfileView = { profile: Profile | undefined; isOnboarding: boolean; isEditing: boolean; offerTelemetry?: boolean };

async function renderRich(md: Markdown, text: string): Promise<string> {
  const parts: Promise<string>[] = [];
  let last = 0;
  for (const match of text.matchAll(MERMAID_FENCE)) {
    const before = text.slice(last, match.index);
    if (before.trim() !== '') {
      parts.push(md(before));
    }
    parts.push(
      Promise.resolve(
        `<div class="mermaid-block"><pre class="mermaid-source">${escapeHtml(match[2])}</pre></div>`,
      ),
    );
    last = (match.index ?? 0) + match[0].length;
  }
  const rest = text.slice(last);
  if (rest.trim() !== '' || parts.length === 0) {
    parts.push(md(rest));
  }
  return (await Promise.all(parts)).join('');
}

function fence(code: string, language: string): string {
  const longestRun = Math.max(2, ...(code.match(/`+/g) ?? []).map((run) => run.length));
  const ticks = '`'.repeat(longestRun + 1);
  return `${ticks}${FENCE_LANGUAGES[language] ?? language}\n${code}\n${ticks}`;
}

const DIFF_SIGN: Record<DiffLine['kind'], string> = { add: '+', del: '-', context: ' ', gap: '⋯' };

function renderDiff(diff: DiffLine[]): string {
  const lines = diff
    .map(
      (line) =>
        `<span class="diff-line ${line.kind}"><span class="sign">${DIFF_SIGN[line.kind] ?? ' '}</span><span class="text">${escapeHtml(line.text)}</span></span>`,
    )
    .join('');
  return `<pre class="diff"><code>${lines}</code></pre>`;
}

function callout(kind: string, label: string, html: string): string {
  return html
    ? `<div class="callout ${kind}"><span class="label">${label}</span><div class="md">${html}</div></div>`
    : '';
}

async function renderComplexity(md: Markdown, complexity: Complexity | undefined): Promise<string> {
  const chip = (label: string, value: unknown) =>
    typeof value === 'string' && value.trim()
      ? `<span class="big-o"><span class="k">${label}</span><code>${escapeHtml(value.trim())}</code></span>`
      : '';
  const chips = chip('Time', complexity?.time) + chip('Space', complexity?.space);
  if (!chips) {
    return '';
  }
  const note = typeof complexity?.note === 'string' && complexity.note.trim() ? await renderRich(md, complexity.note) : '';
  return `<div class="callout complexity"><span class="label">Complexity</span><div class="big-os">${chips}</div>${
    note ? `<div class="md">${note}</div>` : ''
  }</div>`;
}

function kindClass(section: GuideSection): string {
  return `kind-${section.kind}`;
}

async function renderSectionTag(md: Markdown, sections: GuideSection[], index: number): Promise<string> {
  const section = sectionAt(sections, index);
  if (!section) {
    return '';
  }
  const position = index - section.start + 1;
  const isFirst = position === 1;
  const summary = isFirst && section.summary ? await renderRich(md, section.summary) : '';
  return `
    <div class="section-head ${kindClass(section)}">
      <div class="section-tag">
        <span class="dot"></span><span class="t">${escapeHtml(section.title)}</span>
        ${section.count > 1 ? `<span class="count">${position} of ${section.count}</span>` : ''}
      </div>
      ${summary ? `<div class="section-summary md">${summary}</div>` : ''}
    </div>`;
}

function renderSectionMap(sections: GuideSection[]): string {
  if (sections.length < 2) {
    return '';
  }
  const items = sections
    .map(
      (section) => `
        <li><button class="section-chip ${kindClass(section)}" data-goto="${section.start}">
          <span class="dot"></span><span class="t">${escapeHtml(section.title)}</span><span class="count">${section.count}</span>
        </button></li>`,
    )
    .join('');
  return `<div class="section-map"><span class="label">In this tour</span><ol>${items}</ol></div>`;
}

function renderProgress(sections: GuideSection[], index: number, total: number): string {
  if (sections.length < 2) {
    const percent = Math.round(((index + 1) / total) * 100);
    return `<div class="progress"><span style="width: ${percent}%"></span></div>`;
  }
  const segments = sections
    .map((section) => {
      const done = Math.max(0, Math.min(section.count, index - section.start + 1));
      const percent = Math.round((done / section.count) * 100);
      return `<span class="segment ${kindClass(section)}" style="flex: ${section.count}" title="${escapeHtml(section.title)}"><span style="width: ${percent}%"></span></span>`;
    })
    .join('');
  return `<div class="progress segmented">${segments}</div>`;
}

function renderOutline(tour: NonNullable<GuideState['tour']>): string {
  const item = (step: { title: string; where: string }, i: number) => `
    <li class="${i === tour.index ? 'current' : ''}">
      <button class="step-link" data-goto="${i}">
        <span class="n">${i + 1}</span>
        <span class="t">${escapeHtml(step.title)}</span>
        <span class="w">${escapeHtml(step.where)}</span>
      </button>
    </li>`;
  if (tour.sections.length === 0) {
    return `<section class="steps"><h4>All steps</h4><ol>${tour.steps.map(item).join('')}</ol></section>`;
  }
  const groups = tour.sections
    .map((section) => {
      const isCurrent = tour.index >= section.start && tour.index < section.start + section.count;
      const items = tour.steps
        .slice(section.start, section.start + section.count)
        .map((step, offset) => item(step, section.start + offset))
        .join('');
      return `
        <div class="outline-section ${kindClass(section)} ${isCurrent ? 'current' : ''}">
          <button class="outline-heading" data-goto="${section.start}">
            <span class="dot"></span><span class="t">${escapeHtml(section.title)}</span><span class="count">${plural(section.count, 'step')}</span>
          </button>
          <ol>${items}</ol>
        </div>`;
    })
    .join('');
  return `<section class="steps"><h4>Outline</h4>${groups}</section>`;
}

async function renderStep(
  md: Markdown,
  step: CurrentStep,
  index: number,
  total: number,
  question: string | undefined,
  intro: string,
  sections: GuideSection[],
): Promise<string> {
  const isLast = index === total - 1;
  const section = sectionAt(sections, index);
  const following = sectionAt(sections, index + 1);
  const nextLabel = isLast
    ? 'Finish ✓'
    : following && following !== section
      ? `Next: ${escapeHtml(following.title)} →`
      : 'Next →';
  const optional = (text: string | undefined) => (text ? renderRich(md, text) : Promise.resolve(''));
  const diff = Array.isArray(step.diff) && step.diff.length > 0 ? step.diff : undefined;
  const contentWeight =
    (step.what?.length ?? 0) +
    (step.explain?.length ?? 0) +
    (step.note?.length ?? 0) +
    (step.diff?.length ?? 0) * 40 +
    step.code.split('\n').length * 40;
  const isLongStep =
    (step.explain?.length ?? 0) > 500 ||
    contentWeight > 1200 ||
    step.code.split('\n').length > 20 ||
    (step.diff?.length ?? 0) > 20;
  const remember = step.remember?.length
    ? Promise.all(step.remember.slice(0, 4).map((item) => renderRich(md, item))).then(
        (items) =>
          `<div class="remember"><span class="label">What to remember</span><ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul></div>`,
      )
    : Promise.resolve('');
  const [sectionTag, complexity, what, explain, note, why, take, learn, watch, rememberHtml, food, code, quick] =
    await Promise.all([
      renderSectionTag(md, sections, index),
      renderComplexity(md, step.complexity),
      renderRich(md, step.what),
      optional(step.explain),
      optional(step.note),
      optional(step.why),
      optional(step.take),
      optional(step.learn),
      optional(step.watch),
      remember,
      optional(isLast ? question : undefined),
      md(fence(step.code, step.language)),
      step.quickCheck ? renderQuickCheck(md, step.quickCheck) : Promise.resolve(''),
    ]);
  const isOpen = step.code.split('\n').length <= OPEN_CODE_MAX_LINES;
  const explainSection = explain
    ? `<details class="callout explain"${isLongStep ? '' : ' open'}>
        <summary class="label">Under the hood</summary>
        <div class="md">${explain}</div>
      </details>`
    : '';
  const diffSection = diff
    ? `<details class="code diff-view"${!isLongStep && diff.length <= OPEN_CODE_MAX_LINES ? ' open' : ''}>
        <summary>Changes</summary>
        ${renderDiff(diff)}
      </details>`
    : '';
  return `
    <section class="card step">
      ${intro}
      ${sectionTag}
      <h3>${escapeHtml(step.title)}</h3>
      <a href="#" class="where" data-action="reveal">${escapeHtml(step.where)}</a>
      <div class="md">${what}</div>
      ${explainSection}
      ${complexity}
      ${callout('note', 'Note', note)}
      ${callout('why', 'Why it is here', why)}
      ${callout('take', 'My take', take)}
      ${callout('learn', 'Something worth learning', learn)}
      ${callout('watch', 'Watch out for this', watch)}
      ${rememberHtml}
      ${quick}
      ${diffSection}
      <details class="code"${isOpen && !diff && !isLongStep ? ' open' : ''}>
        <summary>Code</summary>
        <div class="md">${code}</div>
      </details>
      <div class="nav">
        <button class="secondary" data-command="${COMMANDS.prev}" ${index === 0 ? 'disabled' : ''}>← Back</button>
        <button class="primary" data-command="${COMMANDS.next}">${nextLabel}</button>
        <button class="ghost" data-command="${COMMANDS.end}">End tour</button>
      </div>
      ${callout('food', 'Food for thought', food)}
    </section>`;
}

async function renderQuickCheck(md: Markdown, item: RecallView): Promise<string> {
  const isOpen = item.checked === true || item.feedback !== undefined;
  const label = item.checked ? 'Quick check · answered' : 'Quick check · try it now or in the quiz';
  return `<details class="quick-check" data-key="quick-${escapeHtml(item.id)}"${isOpen ? ' open' : ''}>
      <summary class="label">${label}</summary>
      ${await renderRecallItem(md, { ...item, code: undefined, step: undefined, where: undefined }, 'quick')}
    </details>`;
}

async function renderExchange(md: Markdown, exchange: Exchange): Promise<string> {
  const answer = exchange.answer
    ? `<div class="md">${await renderRich(md, exchange.answer)}</div>`
    : exchange.isStale
      ? '<p class="muted">Still waiting. Claude picks questions up once its session is idle; check the Claude Code terminal.</p>'
      : `<div class="answer-skeleton" role="status" aria-live="polite" aria-busy="true" aria-label="Braniac is thinking">
          <div class="skeleton-line"></div>
          <div class="skeleton-line medium"></div>
          <div class="skeleton-line short"></div>
        </div>`;
  const where =
    exchange.file && exchange.line !== undefined
      ? `<a href="#" class="where" data-action="revealExchange" data-id="${escapeHtml(exchange.id)}">${escapeHtml(
          exchange.file.split(/[\\/]/).pop() ?? exchange.file,
        )} · ${exchange.endLine && exchange.endLine > exchange.line ? `lines ${exchange.line}–${exchange.endLine}` : `line ${exchange.line}`}</a>`
      : '';
  return `
    <article class="exchange">
      ${exchange.question ? `<div class="question">${escapeHtml(exchange.question)}</div>` : ''}
      <div class="answer">${answer}</div>
      ${where}
    </article>`;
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
  return `${date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    ...(isThisYear ? {} : { year: 'numeric' }),
  })} ${time}`;
}

export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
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
  const scoped = scope === 'all' ? sessions : inProject;
  const pageSize = HISTORY_PAGE_SIZE;
  const pageCount = Math.max(1, Math.ceil(scoped.length / pageSize));
  const current = Math.min(Math.max(0, Math.trunc(page) || 0), pageCount - 1);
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

function renderScopeToggle(view: HistoryView): string {
  const option = (scope: HistoryScope, label: string) =>
    `<button class="${view.scope === scope ? 'on' : ''}" data-action="historyScope" data-id="${scope}" aria-pressed="${view.scope === scope}">${label}</button>`;
  return `<div class="scope-toggle" role="group" aria-label="Which sessions to list">${option('project', 'This project')}${option('all', 'All projects')}</div>`;
}

function renderHistoryPager(view: HistoryView): string {
  if (view.pageCount <= 1) {
    return '';
  }
  const from = view.page * view.pageSize + 1;
  const to = view.page * view.pageSize + view.sessions.length;
  return `<div class="history-pager" role="group" aria-label="Past session pages">
    <button class="secondary" data-action="historyPage" data-id="${view.page - 1}" ${view.page === 0 ? 'disabled' : ''}>← Previous</button>
    <span class="pager-label">${from}–${to} of ${view.total}</span>
    <button class="secondary" data-action="historyPage" data-id="${view.page + 1}" ${view.page >= view.pageCount - 1 ? 'disabled' : ''}>Next →</button>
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
  const pageCount = Math.max(1, Math.ceil(questions.length / pageSize));
  const current = Math.min(Math.max(0, Math.trunc(page) || 0), pageCount - 1);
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
  return `<div class="qa-pager" role="group" aria-label="Question pages">
    <button class="secondary" data-action="questionsPage" data-id="${view.page - 1}" ${view.page === 0 ? 'disabled' : ''}>← Previous</button>
    <span class="pager-label">${from}–${to} of ${view.total}</span>
    <button class="secondary" data-action="questionsPage" data-id="${view.page + 1}" ${view.page >= view.pageCount - 1 ? 'disabled' : ''}>Next →</button>
  </div>`;
}

function renderHistory(view: HistoryView, state: GuideState): string {
  const current = state.tour;
  const sessions = view.sessions
    .map((session, i) => {
      const isCurrentSession =
        current?.sessionId === session.sessionId && session.tours.some((tour) => tour.id === current.id);
      const tours = session.tours
        .map((tour) => {
          const isCurrent = isCurrentSession && current?.id === tour.id;
          const chips = [
            `<span class="chip" title="${plural(tour.stepCount, 'step')}">${icon('steps')}${tour.stepCount}</span>`,
            ...(tour.questionCount > 0
              ? [`<span class="chip" title="${plural(tour.questionCount, 'question')}">${icon('question')}${tour.questionCount}</span>`]
              : []),
          ].join('');
          return `
            <li class="${isCurrent ? 'current' : ''}">
              <button class="history-link" data-replay="${escapeHtml(tour.id)}" data-session="${escapeHtml(session.sessionId)}" title="Replay this tour">
                <span class="play">${icon('play')}</span>
                <span class="body">
                  <span class="t">${escapeHtml(tour.title)}</span>
                  <span class="meta"><span class="when">${escapeHtml(formatWhen(tour.createdAt))}</span>${chips}</span>
                </span>
              </button>
            </li>`;
        })
        .join('');
      const isOpenByDefault = isCurrentSession || (current === undefined && i === 0);
      const folder = session.folder
        ? `<span class="folder" title="${escapeHtml(session.cwd ?? session.folder)}">${icon('folder')}<span>${escapeHtml(session.folder)}</span></span>`
        : '';
      return `
        <details class="history-session" data-key="session:${escapeHtml(session.key)}" ${isOpenByDefault ? 'open' : ''}>
          <summary>
            <span class="chev">${icon('chevron')}</span>
            <span class="body">
              <span class="t">${escapeHtml(session.title)}</span>
              ${folder}
              <span class="w">${escapeHtml(formatWhen(session.updatedAt))} · ${plural(session.tours.length, 'tour')}</span>
            </span>
          </summary>
          <ol class="history-tours">${tours}</ol>
        </details>`;
    })
    .join('');
  const elsewhere =
    view.scope === 'project' && view.otherCount > 0
      ? ` ${plural(view.otherCount, 'session')} from other projects ${view.otherCount === 1 ? 'is' : 'are'} under <strong>All projects</strong>.`
      : '';
  const empty =
    view.scope === 'all'
      ? 'No past tours yet. Every tour Claude plays is kept here, so you can replay it later.'
      : `No past tours for this project yet.${elsewhere || ' Every tour Claude plays here is kept, so you can replay it later.'}`;
  const body = view.total
    ? `<div class="history-list">${sessions}</div>${renderHistoryPager(view)}`
    : `<div class="history-empty"><span class="history-empty-mascot">${mascot()}</span><p>${empty}</p></div>`;
  const heading = `
    <span class="heading-icon">${icon('history')}</span>
    <span class="heading-text">Past sessions</span>
    ${view.total ? `<span class="count-pill">${view.total}</span>` : ''}
    <button class="icon-button" data-action="refreshHistory" title="Refresh">${icon('refresh')}</button>`;
  const content = `${renderScopeToggle(view)}${body}`;
  return current
    ? `<details class="history" data-key="history"><summary class="panel-heading">${icon('chevron')}${heading}</summary>${content}</details>`
    : `<section class="history"><h4 class="panel-heading">${heading}</h4>${content}</section>`;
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

function renderOnboarding(profile: Profile | undefined, isEditing: boolean, offerTelemetry = false): string {
  const goals = profile?.goals.map((goal) => goal.id) ?? [];
  const quiz = profile?.quiz ?? DEFAULT_QUIZ_SETTINGS;
  const levels = LEVELS.map(
    (level) => `
      <li><button class="level-option ${profile?.level === level.id ? 'selected' : ''}" data-ob-level="${level.id}" aria-pressed="${profile?.level === level.id}">
        <span class="t">${escapeHtml(level.label)}</span>
        <span class="w">${escapeHtml(level.detail)}</span>
      </button></li>`,
  ).join('');
  const topics = TOPICS.map((topic) => {
    const isPicked = goals.includes(topic.id);
    return `
      <li><button class="topic ${isPicked ? 'selected' : ''}" data-ob-topic="${topic.id}" data-label="${escapeHtml(topic.label)}" aria-pressed="${isPicked}">
        <span class="check">${icon('check')}</span>
        <span class="t">${escapeHtml(topic.label)}</span>
        <span class="w">${escapeHtml(topic.detail)}</span>
      </button></li>`;
  }).join('');
  const counts = QUIZ_QUESTIONS.map(
    (count) =>
      `<button class="${quiz.questions === count ? 'selected' : ''}" data-ob-quiz-count="${count}" aria-pressed="${quiz.questions === count}">${count}</button>`,
  ).join('');
  const dots = (isEditing ? [1, 2, 3, 4] : [0, 1, 2, 3, 4])
    .map((n) => `<span class="ob-dot" data-dot="${n}"></span>`)
    .join('');
  const skip = isEditing ? '<button class="ghost" data-ob-cancel>Cancel</button>' : '<button class="ghost" data-ob-skip>Skip for now</button>';
  const pluginStep = isEditing
    ? ''
    : `
      <div class="ob-step" data-ob-step="0">
        <h4>Claude Code plugin</h4>
        <p class="muted-plain">Braniac's tours and answers are written by Claude Code, through the Braniac plugin.</p>
        <div class="plugin-state card when-checking">
          <span class="plugin-icon">${icon('plug')}</span>
          <span class="body"><span class="t">Checking Claude Code…</span></span>
        </div>
        <div class="plugin-state card ok when-enabled">
          <span class="plugin-icon">${icon('check')}</span>
          <span class="body">
            <span class="t">Plugin installed and on</span>
            <span class="w">Ask Claude Code for a tour of your changes and it plays here.</span>
          </span>
        </div>
        ${renderPluginWarning()}
        <div class="nav">
          <button class="primary" data-ob-nav="1">Next →</button>
          ${skip}
        </div>
      </div>`;
  return `
    <section class="onboarding" data-step="${isEditing ? 1 : 0}">
      <div class="ob-head">
        ${animatedMascot('ob-mascot', 'wave', { once: 'onboarding' })}
        <div class="eyebrow">${isEditing ? 'Edit your learning profile' : 'Welcome to Braniac'} <span class="ob-dots">${dots}</span></div>
        <h2>What do you want to learn?</h2>
        <p class="muted-plain">Braniac uses this to decide which techniques to explain, how deep to go, and which terms to define.</p>
      </div>${pluginStep}
      <div class="ob-step" data-ob-step="1"${isEditing ? '' : ' hidden'}>
        <h4>1 · Your experience</h4>
        <ol class="level-list">${levels}</ol>
        <div class="nav">
          ${isEditing ? '' : '<button class="secondary" data-ob-nav="0">← Back</button>'}
          <button class="primary" data-ob-nav="2" ${profile ? '' : 'disabled'}>Next →</button>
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
          <li><button class="level-option ${quiz.enabled ? 'selected' : ''}" data-ob-quiz-toggle="enabled" aria-pressed="${quiz.enabled}">
            <span class="t">Quiz me after each tour</span>
            <span class="w">Free-recall questions and puzzles, checked by Braniac. Turn it off to finish tours without a quiz.</span>
          </button></li>
        </ol>
        <div class="ob-quiz-controls"${quiz.enabled ? '' : ' hidden'}>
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
        <textarea class="ob-focus" maxlength="${MAX_FOCUS_LENGTH}" rows="3" placeholder="Optional, e.g. &quot;Getting fluent in NestJS&quot; or &quot;Preparing for system design interviews&quot;">${escapeHtml(profile?.focus ?? '')}</textarea>
        <div class="ob-summary card">
          <span class="label">Your topics</span>
          <div class="ob-level"></div>
          <ul class="interest-chips ob-topics"></ul>
          <p class="muted ob-empty">No topics picked: Braniac teaches whatever the code needs.</p>
        </div>
        <p class="ob-quiz-summary muted"></p>
        ${offerTelemetry && !isEditing
          ? `
        <div class="ob-telemetry">
          <p class="muted-plain">Help improve Braniac. We use anonymous usage data to see which features people enjoy and what to improve next.</p>
          <ol class="level-list">
            <li><button class="level-option" data-ob-telemetry aria-pressed="false">
              <span class="t">Send anonymous usage data</span>
              <span class="w">Optional and off by default. We never send code, prompts, file names, or personal data, and you can turn it off any time.</span>
            </button></li>
          </ol>
        </div>`
          : ''}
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
    case 'order-flow':
      return 'Puzzle · put it in order';
    case 'cloze':
      return 'Puzzle · fill the gap';
    case 'cost-check':
      return 'Puzzle · cost check';
    case 'what-breaks':
      return 'What breaks?';
  }
}

function renderStepLink(step: number | undefined): string {
  return step !== undefined
    ? `<button type="button" class="link-button recall-step" data-action="revealStep" data-reveal-step="${step}" title="Go back to the tour step where this answer can be found">← Back to step ${step + 1}</button>`
    : '';
}

function signed(points: number): string {
  return points > 0 ? `+${points}` : String(points);
}

function cellLabel(points: number): string {
  return `${Math.abs(points) === 1 ? 'brain cell' : 'brain cells'}`;
}

function renderAnswerReward(reward: AnswerReward | undefined, key: string): string {
  if (!reward) {
    return '';
  }
  const points = pointsService.floor(reward.points);
  const pointsChip =
    points > 0
      ? `<span class="reward-points positive">${signed(points)} ${cellLabel(points)}</span>`
      : '';
  return `<div class="answer-reward ${reward.mood}" aria-live="polite">
    ${
      reward.mood === 'happy'
        ? animatedMascot('reward-mascot', 'celebrate', { once: `reward:${key}:${reward.text}` })
        : animatedMascot('reward-mascot', 'droop', { mood: 'sad' })
    }
    <span class="reward-copy">${escapeHtml(reward.text)}</span>
    ${pointsChip}
  </div>`;
}

function renderRewardBar(reward: NonNullable<RecallState['reward']>): string {
  return `<div class="reward-bar">
    <span class="reward-total">${pointsService.floor(reward.total)} brain cells</span>
    <span class="reward-earned">${signed(pointsService.floor(reward.earned))} this quiz</span>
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

function renderTier(tier: TierView): string {
  const milestone = tier.next
    ? `${tier.next.remaining} ${cellLabel(tier.next.remaining)} to ${escapeHtml(tier.next.label)}`
    : 'Top tier reached';
  const parts = [
    `<div class="points-tier">
      <span class="tier-chip tier-${tier.id}">${escapeHtml(tier.label)}</span>
      <span class="points-next">${milestone}</span>
    </div>`,
  ];
  if (tier.next) {
    const percent = Math.round(tier.next.progress * 100);
    parts.push(
      `<div class="points-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" aria-label="${escapeHtml(milestone)}"><span style="width: ${percent}%"></span></div>`,
    );
  }
  parts.push(`<p class="muted-plain points-tier-note">${escapeHtml(tier.description)}</p>`);
  return parts.join('');
}

function renderRetention(points: PointsView): string {
  const retention = points.retention;
  if (!retention) {
    return '';
  }
  const percent = Math.round(retention.ratio * 100);
  const text =
    retention.kept === 0
      ? `Nothing kept yet · 0 of ${retention.reviewed} reviewed.`
      : retention.kept === retention.reviewed
        ? `You've kept everything you reviewed · ${retention.reviewed} of ${retention.reviewed}.`
        : `You've kept ${percent}% of what you reviewed · ${retention.kept} of ${retention.reviewed}.`;
  return `<p class="points-stat">${text}</p>`;
}

function renderTopic(points: PointsView): string {
  const topic = points.topic;
  if (!topic) {
    return '';
  }
  return `<p class="points-stat">Strongest topic: ${escapeHtml(topic.label)} · ${topic.kept} of ${topic.reviewed} kept.</p>`;
}

function renderPointsCard(points: PointsView | undefined): string {
  if (!points) {
    return '';
  }
  const tier = points.tier ?? pointsService.tierFor(points.total);
  const weekPoints = pointsService.floor(points.week);
  const week =
    weekPoints === 0
      ? ''
      : ` · ${signed(weekPoints)} ${cellLabel(weekPoints)} in the last 7 days`;
  const total = pointsService.floor(points.total);
  const summary =
    points.quizzes === 0
      ? 'Finish a quiz to start your count.'
      : `${points.quizzes} ${points.quizzes === 1 ? 'quiz' : 'quizzes'} finished${week}`;
  return `<section class="card points-card tier-${tier.id}">
    <div class="points-head">
      <span class="points-mascot">${mascot()}<span class="points-neurons" aria-hidden="true"></span></span>
      <div class="points-copy">
        <div class="eyebrow">Your brain cells</div>
        <div class="points-total">${total} ${cellLabel(total)}</div>
      </div>
    </div>
    ${renderTier(tier)}
    ${summary ? `<p class="muted-plain">${summary}</p>` : ''}
    ${renderRetention(points)}
    ${renderTopic(points)}
    ${renderBadges(points.badges)}
  </section>`;
}

function quizResultCopy(reward: NonNullable<RecallState['reward']>): {
  label: string;
  text: string;
} {
  const questions = `${reward.totalItems} ${reward.totalItems === 1 ? 'question' : 'questions'}`;
  const earned = pointsService.floor(reward.earned);
  if (earned > 0) {
    return {
      label: 'Quiz complete',
      text: `You answered all ${questions} and earned ${signed(earned)} ${cellLabel(earned)}.`,
    };
  }
  return {
    label: 'Quiz complete',
    text: `You answered all ${questions}. The ones you missed are marked, and the next tour starts fresh.`,
  };
}

function renderQuizComplete(reward: NonNullable<RecallState['reward']>): string {
  const copy = quizResultCopy(reward);
  const total = pointsService.floor(reward.total);
  return `<div class="quiz-result complete" role="status">
    ${animatedMascot('result-mascot', 'celebrate', { once: `result:${reward.quizzes}:${total}` })}
    <div class="result-body">
      <span class="label">${copy.label}</span>
      <p>${copy.text}</p>
      <p class="muted-plain">${total} ${cellLabel(total)} total · ${reward.quizzes} ${reward.quizzes === 1 ? 'quiz' : 'quizzes'} finished</p>
      ${renderBadges(reward.badges)}
    </div>
  </div>`;
}

function renderQuizSkipped(reward: NonNullable<RecallState['reward']>): string {
  const total = pointsService.floor(reward.total);
  const questions = `${reward.totalItems} ${reward.totalItems === 1 ? 'question' : 'questions'}`;
  return `<div class="quiz-result skipped" role="status">
    ${animatedMascot('result-mascot', 'wave', { once: `skipped:${reward.totalItems}:${total}` })}
    <div class="result-body">
      <span class="label">Quiz skipped</span>
      <p>You skipped the ${questions}. Your next tour starts fresh.</p>
      <p class="muted-plain">${total} ${cellLabel(total)} total</p>
    </div>
  </div>`;
}

async function renderActivity(
  md: Markdown,
  activity: ActivityView,
  index: number,
): Promise<string> {
  const [prompt, explain] = await Promise.all([
    renderRich(md, activity.prompt),
    renderRich(md, activity.explain),
  ]);
  const rated = activity.checked === true;
  const rating = activity.lastRating;
  const disabled = rated ? ' disabled' : '';
  const answerAttr =
    activity.kind === 'order-flow'
      ? activity.payload.answer.join(',')
      : activity.kind === 'cloze'
        ? activity.payload.answer
        : activity.kind === 'cost-check'
          ? JSON.stringify(activity.payload.answer)
          : '';
  const last = rating ? `<span class="recall-last">Last time: ${escapeHtml(RATING_LABELS[rating])}</span>` : '';
  const stepLink = renderStepLink(activity.step);
  const where =
    activity.where || stepLink
      ? `<div class="recall-where">${activity.where ? escapeHtml(activity.where) : ''}${stepLink}</div>`
      : '';
  const statusText = rating
    ? rated && rating === 'missed' && activity.kind === 'cloze'
      ? `The answer is ${activity.payload.answer}.`
      : RATING_LABELS[rating]
    : '';

  let body = '';
  let actions = '';
  let feedbackBlock = '';

  if (activity.kind === 'order-flow') {
    const labels = new Map(activity.payload.nodes.map((node) => [node.id, node.label]));
    const items = activity.payload.start
      .map(
        (id) => `
          <li class="order-item" data-node-id="${escapeHtml(id)}">
            <span class="order-move">
              <button type="button" class="icon-button" data-order-up aria-label="Move up"${disabled}>↑</button>
              <button type="button" class="icon-button" data-order-down aria-label="Move down"${disabled}>↓</button>
            </span>
            <span class="order-label">${escapeHtml(labels.get(id) ?? id)}</span>
          </li>`,
      )
      .join('');
    body = `
      <p class="activity-hint">Put the steps back in order. Use the arrows; there is no drag.</p>
      <ol class="order-list" data-answer="${escapeHtml(activity.payload.answer.join(','))}" data-start="${escapeHtml(activity.payload.start.join(','))}">${items}</ol>`;
    actions = `
      <button class="secondary" data-activity-check${disabled}>Check order</button>
      <button class="ghost" data-order-reset${disabled}>Reset</button>`;
  } else if (activity.kind === 'cloze') {
    const parts = activity.payload.code.split('___');
    const filled = activity.checked === true && activity.lastAnswer ? activity.lastAnswer : undefined;
    const blankClass = filled && activity.lastRating === 'missed' ? 'cloze-blank wrong' : 'cloze-blank';
    const code =
      parts.length === 2
        ? `${escapeHtml(parts[0])}<span class="${blankClass}" data-cloze-blank>${filled ? escapeHtml(filled) : '?'}</span>${escapeHtml(parts[1])}`
        : escapeHtml(activity.payload.code);
    const options = activity.payload.options?.length
      ? `<div class="cloze-options">${activity.payload.options
          .map(
            (option) =>
              `<button type="button" class="secondary" data-cloze-option="${escapeHtml(option)}"${disabled}>${escapeHtml(option)}</button>`,
          )
          .join('')}</div>`
      : `
        <div class="cloze-row">
          <input class="activity-input" data-draft-key="${escapeHtml(activity.recallId)}" placeholder="Fill the gap" autocomplete="off" spellcheck="false"${disabled}>
          <button class="secondary" data-activity-check${disabled}>Check</button>
        </div>`;
    body = `<pre class="activity-code"><code>${code}</code></pre>${options}`;
    actions = '';
  } else if (activity.kind === 'cost-check') {
    const choices = (options: string[]) =>
      `<option value="">Choose…</option>${options
        .map((option) => `<option value="${escapeHtml(option)}">${escapeHtml(option)}</option>`)
        .join('')}`;
    body = `
      <pre class="activity-code"><code>${escapeHtml(activity.payload.code)}</code></pre>
      <div class="cost-grid">
        <label class="activity-field">Time complexity
          <select class="activity-select" data-cost="time" data-draft-key="${escapeHtml(activity.recallId)}:time"${disabled}>${choices(activity.payload.timeOptions)}</select>
        </label>
        <label class="activity-field">Space complexity
          <select class="activity-select" data-cost="space" data-draft-key="${escapeHtml(activity.recallId)}:space"${disabled}>${choices(activity.payload.spaceOptions)}</select>
        </label>
      </div>`;
    actions = `<button class="secondary" data-activity-check${disabled}>Check</button>`;
  } else {
    const change = await renderRich(md, activity.payload.change);
    const feedback = activity.feedback;
    const checking = feedback?.pending === true;
    feedbackBlock = `${await renderCheckFeedback(md, feedback)}${rated ? '' : renderSelfRate(feedback, 0)}`;
    body = `
      <div class="activity-change md">${change}</div>
      <pre class="activity-code"><code>${escapeHtml(activity.payload.code)}</code></pre>
      <label class="recall-label" for="activity-answer-${index}">What happens?</label>
      <textarea class="activity-input recall-answer" id="activity-answer-${index}" data-draft-key="${escapeHtml(activity.recallId)}" rows="2" placeholder="Write your answer, then check it with Braniac."${disabled}></textarea>`;
    actions = rated
      ? ''
      : `<button class="secondary" data-activity-check-ai${checking ? ' disabled' : ''}>${checkLabel(feedback)}</button>`;
  }

  return `
    <article class="activity-item" data-activity-id="${escapeHtml(activity.id)}" data-recall-id="${escapeHtml(activity.recallId)}" data-kind="${escapeHtml(activity.kind)}" data-answer="${escapeHtml(answerAttr)}" data-attempts="${activity.attempts ?? 0}" data-rated="${rated}" data-rating="${rating ? escapeHtml(rating) : ''}" data-concept="${escapeHtml(activity.concept ?? '')}">
      <div class="activity-eyebrow">
        <span class="activity-kind">${escapeHtml(activityKindLabel(activity))}</span>
        ${last}
      </div>
      <div class="recall-q md">${prompt}</div>
      ${where}
      ${body}
      ${actions ? `<div class="activity-actions">${actions}</div>` : ''}
      ${feedbackBlock}
      ${renderAnswerReward(activity.reward, activity.recallId)}
      <div class="activity-status" aria-live="polite">${escapeHtml(statusText)}</div>
      <div class="activity-explain"${rated ? '' : ' hidden'}>
        <span class="label">Why</span>
        <div class="md">${explain}</div>
      </div>
    </article>`;
}

function checkLabel(feedback: CheckFeedback | undefined): string {
  if (feedback?.pending) {
    return 'Checking...';
  }
  return feedback?.text ? 'Check again' : 'Check answer';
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

function feedbackMascot(feedback: CheckFeedback | undefined): string {
  if (!feedback) {
    return '';
  }
  if (feedback.pending) {
    return animatedMascot('feedback-mascot', 'think');
  }
  if (feedback.stale) {
    return animatedMascot('feedback-mascot', 'sleepy');
  }
  if (feedback.verdict === 'close') {
    return animatedMascot('feedback-mascot', 'nod', { once: `nod:${(feedback.text ?? '').slice(0, 80)}` });
  }
  return animatedMascot('feedback-mascot', feedback.verdict === 'correct' ? 'idle' : 'look');
}

async function renderCheckFeedback(md: Markdown, feedback: CheckFeedback | undefined): Promise<string> {
  const text = feedback?.text ? await renderRich(md, feedback.text) : '';
  const verdict = feedback?.stale ? 'stale' : (feedback?.verdict ?? '');
  return `
      <div class="activity-feedback${verdict ? ` ${verdict}` : ''}" aria-live="polite"${feedback ? '' : ' hidden'}>
        <span class="label">${feedbackMascot(feedback)}${feedbackLabel(feedback)}</span>
        <div class="md">${feedback?.pending ? 'Reading your answer...' : text}</div>
      </div>`;
}

function renderSelfRate(feedback: CheckFeedback | undefined, tries: number): string {
  if (feedback?.pending || !(feedback?.stale || tries >= 3)) {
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

async function renderRecallItem(md: Markdown, item: RecallView, index: number | string): Promise<string> {
  const [question, hint, answer, why] = await Promise.all([
    renderRich(md, item.question),
    item.hint ? renderRich(md, item.hint) : Promise.resolve(''),
    renderRich(md, item.answer),
    item.why ? renderRich(md, item.why) : Promise.resolve(''),
  ]);
  const id = `recall-answer-${index}`;
  const checked = item.checked === true;
  const feedback = item.feedback;
  const checking = feedback?.pending === true;
  const context = item.code
    ? `<details class="recall-code"><summary>Code${item.where ? ` · ${escapeHtml(item.where)}` : ''}</summary><pre><code>${escapeHtml(item.code)}</code></pre></details>${renderStepLink(item.step)}`
    : item.where || item.step !== undefined
      ? `<div class="recall-where">${item.where ? escapeHtml(item.where) : ''}${renderStepLink(item.step)}</div>`
      : '';
  const status = item.answeredEarly
    ? '<span class="recall-last">Answered during the tour</span>'
    : item.lastRating
      ? `<span class="recall-last">Last time: ${escapeHtml(RATING_LABELS[item.lastRating])}</span>`
      : '';
  const whyBlock = why
    ? `<div class="recall-why"><span class="label">Why it matters</span><div class="md">${why}</div></div>`
    : '';
  const checkButton = checked
    ? ''
    : `<div class="activity-actions"><button class="secondary" data-recall-check-ai${checking ? ' disabled' : ''}>${checkLabel(feedback)}</button></div>`;
  return `
    <article class="recall-item" data-recall-id="${escapeHtml(item.id)}" data-attempts="${item.attempts ?? 0}" data-rated="${checked}" data-rating="${checked && item.lastRating ? escapeHtml(item.lastRating) : ''}" data-concept="${escapeHtml(item.concept ?? '')}">
      <div class="recall-q md">${question}</div>
      ${status}
      ${whyBlock}
      ${context}
      <label class="recall-label" for="${id}">Your answer</label>
      <textarea class="recall-answer" id="${id}" data-draft-key="${escapeHtml(item.id)}" rows="2" placeholder="Write your answer, then check it with Braniac."${checked ? ' disabled' : ''}></textarea>
      ${hint ? `<details class="recall-hint"><summary>Hint</summary><div class="md">${hint}</div></details>` : ''}
      ${checkButton}
      ${await renderCheckFeedback(md, feedback)}
      ${checked ? '' : renderSelfRate(feedback, item.tries ?? 0)}
      ${renderAnswerReward(item.reward, item.id)}
      <div class="activity-status" aria-live="polite"></div>
      <div class="recall-model"${checked ? '' : ' hidden'}>
        <span class="label">Model answer</span>
        <div class="md">${answer}</div>
      </div>
    </article>`;
}

async function renderRecall(md: Markdown, recall: RecallState): Promise<string> {
  const activities = await Promise.all(
    (recall.activities ?? []).map((activity, index) => renderActivity(md, activity, index)),
  );
  const items = await Promise.all(recall.items.map((item, index) => renderRecallItem(md, item, index)));
  const feedback = recall.feedback
    ? `<div class="recall-coach" aria-live="polite">
        <span class="label">${animatedMascot('feedback-mascot', recall.feedback.pending ? 'think' : 'idle')}Braniac</span>
        <div class="md">${await renderRich(md, recall.feedback.text ?? 'Reading your answers...')}</div>
      </div>`
    : '';
  const coachButton = recall.feedback
    ? ''
    : '<div class="recall-coach-actions"><button class="secondary" data-recall-coach hidden>Ask Braniac about my answers</button></div>';
  const hasActivities = activities.length > 0;
  const reward = recall.reward;
  const resultCard = reward?.completed
    ? renderQuizComplete(reward)
    : reward?.skipped
      ? renderQuizSkipped(reward)
      : '';
  const onResultPage = recall.result === true && resultCard !== '';
  const quizNav = reward?.completed
    ? `<button class="secondary" data-action="closeRecall">Back to the tour</button><button class="primary" data-action="showQuizResult">Complete Tour</button>`
    : `<button class="secondary" data-action="closeRecall">Back to the tour</button><button class="ghost" data-action="skipQuiz">Skip quiz</button>`;
  const resultNav = reward?.completed
    ? `<button class="secondary" data-action="closeRecall">Back to the tour</button><button class="primary" data-command="${COMMANDS.end}">Complete Tour</button>`
    : `<button class="secondary" data-action="closeRecall">Back to the tour</button><button class="primary" data-command="${COMMANDS.end}">End tour</button>`;
  const goal = recall.goal ? `<p class="recall-goal">Towards: ${escapeHtml(recall.goal)}</p>` : '';
  const body = onResultPage
    ? `${resultCard}${coachButton}${feedback}`
    : `${activities.join('')}${items.join('')}<div class="recall-summary" aria-live="polite"></div>${coachButton}${feedback}`;
  return `
    <section class="card recall">
      <div class="recall-head">
        <div class="eyebrow">Lock it in</div>
        <h2>${onResultPage ? 'Your result' : hasActivities ? 'Lock in what you read' : 'What do you remember?'}</h2>
        ${onResultPage ? '' : `<p class="muted-plain">${hasActivities ? 'Work through the puzzles, then write your answers and check them with Braniac. The code is still there if you need it.' : 'Write your answers, then check them with Braniac. The code is still there if you need it.'}</p>`}
        ${recall.title ? `<p class="recall-from">${escapeHtml(recall.title)}</p>` : ''}
        ${goal}
        ${reward ? renderRewardBar(reward) : ''}
      </div>
      ${body}
      <div class="nav">${onResultPage ? resultNav : quizNav}</div>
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

export async function renderState(
  md: Markdown,
  state: GuideState,
  history: HistoryView,
  view: ProfileView,
): Promise<string> {
  if (view.isOnboarding || view.isEditing) {
    return renderOnboarding(view.profile, view.isEditing, view.offerTelemetry);
  }
  const parts: string[] = [`<div class="plugin-warning">${renderPluginWarning()}</div>`];
  const tour = state.tour;

  if (state.recall?.active) {
    parts.push(await renderRecall(md, state.recall));
  } else if (tour) {
    const [overview, benefit] = await Promise.all([
      tour.overview ? renderRich(md, tour.overview).then((html) => `<div class="overview md">${html}</div>`) : '',
      tour.benefit ? renderRich(md, tour.benefit) : '',
    ]);
    const collapsible = (kind: string, label: string, html: string, isOpen: boolean) =>
      html
        ? `<details class="callout ${kind}" ${isOpen ? 'open' : ''}><summary class="label">${label}</summary><div class="md">${html}</div></details>`
        : '';
    const isFirst = tour.index === 0;
    const intro = isFirst
      ? `<div class="intro">
          <h2>${escapeHtml(tour.title)}</h2>
          ${overview}
          ${collapsible('benefit', "Why it's worth it", benefit, false)}
          ${renderSectionMap(tour.sections)}
        </div>`
      : '';
    const counter = `Step ${tour.index + 1} of ${tour.total}`;
    parts.push(`
      <header class="tour">
        <div class="eyebrow">${tour.isReplay ? `<span class="badge">Replay · ${escapeHtml(formatWhen(tour.createdAt))}</span> ` : ''}${isFirst ? counter : `${counter} · ${escapeHtml(tour.title)}`}</div>
        ${renderProgress(tour.sections, tour.index, tour.total)}
      </header>`);
    const queued = state.queued ?? [];
    if (queued.length > 0) {
      const titles = queued.map((queuedTour) => escapeHtml(queuedTour.title)).join(', ');
      parts.push(
        `<div class="queue-notice">${icon('play')}<span>${plural(queued.length, 'tour')} queued: ${titles} will play next.</span></div>`,
      );
    }
    if (tour.current && !state.refreshing) {
      parts.push(await renderStep(md, tour.current, tour.index, tour.total, tour.question, intro, tour.sections));
    } else if (state.refreshing) {
      parts.push(renderTourSkeleton());
    } else if (intro) {
      parts.push(`<section class="card step">${intro}</section>`);
    }
  } else {
    parts.push(`
      <section class="empty">
        ${animatedMascot('empty-mascot', 'look')}
        <h2>No tour running</h2>
        <p>Ask Claude Code for a change and I'll walk you through what shipped.</p>
        <p class="empty-hint">Run <code>/braniac:tour</code> to start a tour now.</p>
      </section>`);
    parts.push(renderPointsCard(state.points));
    parts.push(renderHistory(history, state));
  }

  const sessionId = state.tour?.sessionId;
  if (sessionId !== undefined && state.exchanges.length > 0) {
    const visible = state.exchanges.filter(
      (exchange) => exchange.sessionId === undefined || exchange.sessionId === sessionId,
    );
    const questions = questionsView(visible, state.questionsPage ?? 0, sessionId);
    const updates = [...visible].reverse().filter((exchange) => !exchange.question && exchange.answer);
    if (questions.total > 0) {
      const exchanges = await Promise.all(questions.exchanges.map((exchange) => renderExchange(md, exchange)));
      parts.push(
        `<section class="qa"><h4>Questions</h4>${exchanges.join('')}${renderQuestionsPager(questions)}</section>`,
      );
    }
    if (updates.length > 0) {
      const exchanges = await Promise.all(updates.map((exchange) => renderExchange(md, exchange)));
      parts.push(`<section class="qa updates"><h4>Updates from Claude</h4>${exchanges.join('')}</section>`);
    }
  }

  if (tour && !state.recall?.active) {
    parts.push(renderOutline(tour));
    parts.push(renderHistory(history, state));
  }

  return parts.join('');
}

export { diagramPageHtml, guidePageHtml } from './guidePage';
export type { PageOptions } from './guidePage';
export { escapeHtml } from './html';
