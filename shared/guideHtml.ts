import type { Complexity, DiffLine } from './protocol';
import { escapeHtml, icon, mascot } from './html';
import type { HistorySession } from './historyTypes';
import { COMMANDS, sectionAt } from './model';
import { RATING_LABELS } from './recall';
import type {
  CurrentStep,
  Exchange,
  GuideSection,
  GuideState,
  ActivityView,
  RecallState,
} from './model';
import { DEFAULT_QUIZ_SETTINGS, LEVELS, MAX_FOCUS_LENGTH, QUIZ_QUESTIONS, TOPICS, levelLabel } from './topics';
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
  const [sectionTag, complexity, what, explain, note, why, take, learn, watch, rememberHtml, food, code] =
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

async function renderExchange(md: Markdown, exchange: Exchange): Promise<string> {
  const answer = exchange.answer
    ? `<div class="md">${await renderRich(md, exchange.answer)}</div>`
    : exchange.isStale
      ? '<p class="muted">Still waiting. Claude picks questions up once its session is idle; check the Claude Code terminal.</p>'
      : `<p class="muted waiting"><span class="thinking" aria-hidden="true">${mascot()}</span><span>Claude is thinking</span></p>`;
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
    : `<div class="history-empty"><span class="history-empty-mascot">${mascot()}</span><p>${empty}</p></div>`;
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
        <span class="ob-mascot">${mascot()}</span>
        <div class="eyebrow">${isEditing ? 'Edit your learning profile' : 'Welcome to Braniac'} <span class="ob-dots">${dots}</span></div>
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
        <p class="ob-error mermaid-error" hidden>Pick at least one topic or describe what you want to learn.</p>
        <div class="nav">
          <button class="secondary" data-ob-nav="3">← Back</button>
          <button class="primary" data-ob-save>Save</button>
        </div>
      </div>
    </section>`;
}

function renderInterests(profile: Profile | undefined): string {
  if (!profile) {
    return `
      <section class="interests card setup">
        <span class="interests-mascot">${mascot()}</span>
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
  const where = activity.where ? `<div class="recall-where">${escapeHtml(activity.where)}</div>` : '';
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
    const feedbackText = feedback?.text ? await renderRich(md, feedback.text) : '';
    const checking = feedback?.pending === true;
    feedbackBlock = `
      <div class="activity-feedback" aria-live="polite"${feedback ? '' : ' hidden'}>
        <span class="label">Braniac</span>
        <div class="md">${checking ? 'Reading your answer...' : feedbackText}</div>
      </div>`;
    body = `
      <div class="activity-change md">${change}</div>
      <pre class="activity-code"><code>${escapeHtml(activity.payload.code)}</code></pre>
      <label class="recall-label" for="activity-answer-${index}">What happens?</label>
      <textarea class="activity-input recall-answer" id="activity-answer-${index}" data-draft-key="${escapeHtml(activity.recallId)}" rows="2" placeholder="Write your answer, then check it with Braniac."${disabled}></textarea>`;
    actions = rated
      ? ''
      : `<button class="secondary" data-activity-check-ai${checking ? ' disabled' : ''}>${checking ? 'Checking...' : feedback?.text ? 'Check again' : 'Check answer'}</button>`;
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
      <div class="activity-status" aria-live="polite">${escapeHtml(statusText)}</div>
      <div class="activity-explain"${rated ? '' : ' hidden'}>
        <span class="label">Why</span>
        <div class="md">${explain}</div>
      </div>
    </article>`;
}

async function renderRecallItem(
  md: Markdown,
  item: RecallState['items'][number],
  index: number,
): Promise<string> {
  const [question, hint, answer] = await Promise.all([
    renderRich(md, item.question),
    item.hint ? renderRich(md, item.hint) : Promise.resolve(''),
    renderRich(md, item.answer),
  ]);
  const id = `recall-answer-${index}`;
  const checked = item.checked === true;
  const feedback = item.feedback;
  const checking = feedback?.pending === true;
  const feedbackText = feedback?.text ? await renderRich(md, feedback.text) : '';
  const context = item.code
    ? `<details class="recall-code"><summary>Code${item.where ? ` · ${escapeHtml(item.where)}` : ''}</summary><pre><code>${escapeHtml(item.code)}</code></pre></details>`
    : item.where
      ? `<div class="recall-where">${escapeHtml(item.where)}</div>`
      : '';
  const feedbackBlock = `
      <div class="activity-feedback" aria-live="polite"${feedback ? '' : ' hidden'}>
        <span class="label">Braniac</span>
        <div class="md">${checking ? 'Reading your answer...' : feedbackText}</div>
      </div>`;
  const checkButton = checked
    ? ''
    : `<div class="activity-actions"><button class="secondary" data-recall-check-ai${checking ? ' disabled' : ''}>${checking ? 'Checking...' : feedback?.text ? 'Check again' : 'Check answer'}</button></div>`;
  return `
    <article class="recall-item" data-recall-id="${escapeHtml(item.id)}" data-attempts="${item.attempts ?? 0}" data-rated="${checked}" data-rating="${checked && item.lastRating ? escapeHtml(item.lastRating) : ''}" data-concept="${escapeHtml(item.concept ?? '')}">
      <div class="recall-q md">${question}</div>
      ${item.lastRating ? `<span class="recall-last">Last time: ${escapeHtml(RATING_LABELS[item.lastRating])}</span>` : ''}
      ${context}
      <label class="recall-label" for="${id}">Your answer</label>
      <textarea class="recall-answer" id="${id}" data-draft-key="${escapeHtml(item.id)}" rows="2" placeholder="Write your answer, then check it with Braniac."${checked ? ' disabled' : ''}></textarea>
      ${hint ? `<details class="recall-hint"><summary>Hint</summary><div class="md">${hint}</div></details>` : ''}
      ${checkButton}
      ${feedbackBlock}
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
        <span class="label">Braniac</span>
        <div class="md">${await renderRich(md, recall.feedback.text ?? 'Reading your answers...')}</div>
      </div>`
    : '';
  const coachButton = recall.feedback
    ? ''
    : '<div class="recall-coach-actions"><button class="secondary" data-recall-coach hidden>Ask Braniac about my answers</button></div>';
  const hasActivities = activities.length > 0;
  return `
    <section class="card recall">
      <div class="recall-head">
        <div class="eyebrow">Lock it in</div>
        <h2>${hasActivities ? 'Lock in what you read' : 'What do you remember?'}</h2>
        <p class="muted-plain">${hasActivities ? 'Work through the puzzles, then write your answers and check them with Braniac. The code is still there if you need it.' : 'Write your answers, then check them with Braniac. The code is still there if you need it.'}</p>
        ${recall.title ? `<p class="recall-from">${escapeHtml(recall.title)}</p>` : ''}
      </div>
      ${activities.join('')}
      ${items.join('')}
      <div class="recall-summary" aria-live="polite"></div>
      ${coachButton}
      ${feedback}
      <div class="nav">
        <button class="secondary" data-action="closeRecall">Back to the tour</button><button class="ghost" data-command="${COMMANDS.end}">End tour</button>
      </div>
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
    if (tour.current) {
      parts.push(await renderStep(md, tour.current, tour.index, tour.total, tour.question, intro, tour.sections));
    } else if (intro) {
      parts.push(`<section class="card step">${intro}</section>`);
    }
  } else {
    parts.push(`
      <section class="empty">
        <span class="empty-mascot">${mascot()}</span>
        <h2>No tour running</h2>
        <p>Ask Claude Code for a change and I'll walk you through what shipped.</p>
        <p class="empty-hint">Run <code>/braniac:tour</code> to start a tour now.</p>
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

  if (tour && !state.recall?.active) {
    parts.push(renderOutline(tour));
    parts.push(renderHistory(history, state));
  }

  return parts.join('');
}

export { diagramPageHtml, guidePageHtml } from './guidePage';
export type { PageOptions } from './guidePage';
export { escapeHtml } from './html';
