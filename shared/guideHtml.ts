import type { Complexity } from './protocol';
import { escapeHtml, icon } from './html';
import type { HistorySession } from './historyTypes';
import { COMMANDS, sectionAt } from './model';
import type { CurrentStep, Exchange, GuideSection, GuideState } from './model';
import { LEVELS, MAX_FOCUS_LENGTH, TOPICS, levelLabel } from './topics';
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

export type ProfileView = { profile: Profile | undefined; isOnboarding: boolean; isEditing: boolean };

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
  const [sectionTag, complexity, what, explain, note, why, take, learn, watch, food, code] = await Promise.all([
    renderSectionTag(md, sections, index),
    renderComplexity(md, step.complexity),
    renderRich(md, step.what),
    optional(step.explain),
    optional(step.note),
    optional(step.why),
    optional(step.take),
    optional(step.learn),
    optional(step.watch),
    optional(isLast ? question : undefined),
    md(fence(step.code, step.language)),
  ]);
  const isOpen = step.code.split('\n').length <= OPEN_CODE_MAX_LINES;
  return `
    <section class="card step">
      ${intro}
      ${sectionTag}
      <h3>${escapeHtml(step.title)}</h3>
      <a href="#" class="where" data-action="reveal">${escapeHtml(step.where)}</a>
      <div class="md">${what}</div>
      ${callout('explain', 'Under the hood', explain)}
      ${complexity}
      ${callout('note', 'Note', note)}
      ${callout('why', 'Why it is here', why)}
      ${callout('take', 'My take', take)}
      ${callout('learn', 'Something worth learning', learn)}
      ${callout('watch', 'Watch out for this', watch)}
      <details class="code" ${isOpen ? 'open' : ''}>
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

async function renderExchange(md: Markdown, exchange: Exchange): Promise<string> {
  const answer = exchange.answer
    ? `<div class="md">${await renderRich(md, exchange.answer)}</div>`
    : exchange.isStale
      ? '<p class="muted">Still waiting. Claude picks questions up once its session is idle; check the Claude Code terminal.</p>'
      : '<p class="muted waiting">Claude is thinking</p>';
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

export type HistoryView = { scope: HistoryScope; sessions: HistorySession[]; otherCount: number };

export function historyView(sessions: HistorySession[], scope: HistoryScope): HistoryView {
  const inProject = sessions.filter((session) => session.isInProject);
  return {
    scope,
    sessions: scope === 'all' ? sessions : inProject,
    otherCount: sessions.length - inProject.length,
  };
}

function renderScopeToggle(view: HistoryView): string {
  const option = (scope: HistoryScope, label: string) =>
    `<button class="${view.scope === scope ? 'on' : ''}" data-action="historyScope" data-id="${scope}" aria-pressed="${view.scope === scope}">${label}</button>`;
  return `<div class="scope-toggle" role="group" aria-label="Which sessions to list">${option('project', 'This project')}${option('all', 'All projects')}</div>`;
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
  const body = view.sessions.length
    ? `<div class="history-list">${sessions}</div>`
    : `<div class="history-empty">${icon('history')}<p>${empty}</p></div>`;
  const heading = `
    <span class="heading-icon">${icon('history')}</span>
    <span class="heading-text">Past sessions</span>
    ${view.sessions.length ? `<span class="count-pill">${view.sessions.length}</span>` : ''}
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

function renderOnboarding(profile: Profile | undefined, isEditing: boolean): string {
  const goals = profile?.goals.map((goal) => goal.id) ?? [];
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
  const dots = (isEditing ? [1, 2, 3] : [0, 1, 2, 3]).map((n) => `<span class="ob-dot" data-dot="${n}"></span>`).join('');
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
        <div class="eyebrow">${isEditing ? 'Edit your topics' : 'Welcome to Braniac'} <span class="ob-dots">${dots}</span></div>
        <h2>What do you want to learn?</h2>
        <p class="muted-plain">Braniac shapes every tour and answer around what you want to learn: which techniques it explains, how deep it goes and which terms it defines.</p>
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
        <h4>3 · Anything specific?</h4>
        <textarea class="ob-focus" maxlength="${MAX_FOCUS_LENGTH}" rows="3" placeholder="Optional, e.g. &quot;Getting fluent in NestJS&quot; or &quot;Preparing for system design interviews&quot;">${escapeHtml(profile?.focus ?? '')}</textarea>
        <div class="ob-summary card">
          <span class="label">Your topics</span>
          <div class="ob-level"></div>
          <ul class="interest-chips ob-topics"></ul>
          <p class="muted ob-empty">No topics picked: Braniac teaches whatever the code needs.</p>
        </div>
        <p class="ob-error mermaid-error" hidden>Pick at least one topic or describe what you want to learn.</p>
        <div class="nav">
          <button class="secondary" data-ob-nav="2">← Back</button>
          <button class="primary" data-ob-save>Save</button>
        </div>
      </div>
    </section>`;
}

function renderInterests(profile: Profile | undefined): string {
  if (!profile) {
    return `
      <section class="interests card setup">
        <span class="interests-icon">${icon('interests')}</span>
        <h3>Learn while you build</h3>
        <p>Tell Braniac which topics interest you, and tours and answers will focus on them.</p>
        <button class="primary" data-action="editProfile">Choose topics</button>
      </section>`;
  }
  const chips = profile.goals
    .map((goal) => {
      const detail = TOPICS.find((topic) => topic.id === goal.id)?.detail;
      return `<li class="interest-chip"${detail ? ` title="${escapeHtml(detail)}"` : ''}>${escapeHtml(goal.label)}</li>`;
    })
    .join('');
  return `
    <section class="interests card">
      <div class="interests-head">
        <span class="interests-icon">${icon('interests')}</span>
        <span class="body">
          <span class="heading-text">Topics of interest</span>
          <span class="level-pill">${escapeHtml(levelLabel(profile.level))}</span>
        </span>
        <button class="link-button" data-action="editProfile" title="Edit topics of interest">${icon('edit')}Edit</button>
      </div>
      ${chips ? `<ul class="interest-chips">${chips}</ul>` : ''}
      ${profile.focus ? `<blockquote class="focus">${escapeHtml(profile.focus)}</blockquote>` : ''}
    </section>`;
}

export async function renderState(
  md: Markdown,
  state: GuideState,
  history: HistoryView,
  view: ProfileView,
): Promise<string> {
  if (view.isOnboarding || view.isEditing) {
    return renderOnboarding(view.profile, view.isEditing);
  }
  const parts: string[] = [`<div class="plugin-warning">${renderPluginWarning()}</div>`];
  const tour = state.tour;

  if (tour) {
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
        `<div class="queue-notice">${icon('play')}<span>${plural(queued.length, 'tour')} queued — ${titles} will play next.</span></div>`,
      );
    }
    if (tour.current) {
      parts.push(await renderStep(md, tour.current, tour.index, tour.total, tour.question, intro, tour.sections));
    } else if (intro) {
      parts.push(`<section class="card step">${intro}</section>`);
    }
  } else {
    parts.push(`
      <section class="empty">
        <h2>No tour running</h2>
        <p>Run <code>/braniac:tour</code> in Claude Code to get a guided tour of your changes.</p>
      </section>`);
    parts.push(renderInterests(view.profile));
    parts.push(renderHistory(history, state));
  }

  if (state.exchanges.length > 0) {
    const ordered = [...state.exchanges].reverse();
    const questions = ordered.filter((exchange) => exchange.question);
    const updates = ordered.filter((exchange) => !exchange.question && exchange.answer);
    if (questions.length > 0) {
      const exchanges = await Promise.all(questions.map((exchange) => renderExchange(md, exchange)));
      parts.push(`<section class="qa"><h4>Questions</h4>${exchanges.join('')}</section>`);
    }
    if (updates.length > 0) {
      const exchanges = await Promise.all(updates.map((exchange) => renderExchange(md, exchange)));
      parts.push(`<section class="qa updates"><h4>Updates from Claude</h4>${exchanges.join('')}</section>`);
    }
  }

  if (tour) {
    parts.push(renderOutline(tour));
    parts.push(renderHistory(history, state));
  }

  return parts.join('');
}

export { diagramPageHtml, guidePageHtml } from './guidePage';
export type { PageOptions } from './guidePage';
export { escapeHtml } from './html';
