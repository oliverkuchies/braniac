import type { EngineHost, HostAgentTask, HostToolDefinition, ProviderProfile, SkillName, ToolName } from './host';

type DiffLine = { kind: 'add' | 'del' | 'context' | 'gap'; text: string };

type Step = {
  file: string;
  line: number;
  endLine?: number;
  code?: string;
  source?: string;
  diff?: DiffLine[];
  remember?: string[];
  title?: string;
  what: string;
  explain?: string;
  complexity?: Complexity;
  note?: string;
  section?: number;
};

type Complexity = { time?: string; space?: string; note?: string };

const MAX_BIG_O_LENGTH = 40;

function toComplexity(raw: unknown): Complexity | undefined {
  if (!isRecord(raw)) {
    return undefined;
  }
  const time = trimmedBigO(raw.time);
  const space = trimmedBigO(raw.space);
  if (!time && !space) {
    return undefined;
  }
  const note = str(raw.note);
  return { time, space, note };
}

function trimmedBigO(value: unknown): string | undefined {
  const text = str(value);
  if (!text) {
    return undefined;
  }
  const shortened = text.trim().slice(0, MAX_BIG_O_LENGTH);
  return shortened;
}

type Section = { title: string; kind?: SectionKind; summary?: string };

type Recall = { question: string; answer: string; hint?: string; concept?: string; why?: string; step?: number };

const MAX_RECALL = 6;
const VERDICTS = ['correct', 'close', 'retry'] as const;
type Verdict = (typeof VERDICTS)[number];

const KIND_ORDER_FLOW = 'order-flow';
const KIND_CLOZE = 'cloze';
const KIND_WHAT_BREAKS = 'what-breaks';
const KIND_COST_CHECK = 'cost-check';
const KIND_SQL_BUILD = 'sql-build';
const ACTIVITY_KINDS = [KIND_ORDER_FLOW, KIND_CLOZE, KIND_WHAT_BREAKS, KIND_COST_CHECK, KIND_SQL_BUILD] as const;
type ActivityKind = (typeof ACTIVITY_KINDS)[number];

type Activity = {
  id: string;
  kind: ActivityKind;
  prompt: string;
  concept?: string;
  step?: number;
  explain: string;
  payload: Record<string, unknown>;
};

const ACTIVITY_NODE_ID = /^[A-Za-z0-9_-]{1,40}$/;
const MAX_ACTIVITIES = 4;

const SECTION_KINDS = ['data', 'api', 'logic', 'ui', 'types', 'tests', 'tooling', 'config', 'docs', 'other'] as const;
type SectionKind = (typeof SECTION_KINDS)[number];
const MAX_SECTION_TITLE_LENGTH = 40;

type RecallItem = {
  question: string;
  answer: string;
  model: string;
  rating: 'got-it' | 'shaky' | 'missed';
  concept?: string;
};

type QuestionActivity = {
  id: string;
  kind: string;
  prompt: string;
  model: string;
  why?: string;
  response: string;
  attempt: number;
};

type Question = {
  id: string;
  tourTitle?: string;
  question: string;
  file?: string;
  line?: number;
  endLine?: number;
  step?: number;
  total?: number;
  code?: string;
  stepTitle?: string;
  section?: string;
  askedAt?: number;
  recall?: RecallItem[];
  activity?: QuestionActivity;
  asked?: string[];
};

type Position = {
  tourId: string;
  step?: number;
  total?: number;
  file?: string;
  line?: number;
  endLine?: number;
  code?: string;
  title?: string;
  ended?: boolean;
  updatedAt?: number;
};

type PlayingTour = {
  id: string;
  title?: string;
  overview?: string;
  cwd?: string;
  steps?: Step[];
  sections?: Section[];
};

const PLUGIN = 'braniac';
const POLL_MS = 1000;
const PICKUP_TRIES = 10;
const PICKUP_WAIT_MS = 300;
const QUESTION_CLAIM_MS = 200;
const QUESTION_HANDLED_FILE = 'question.handled.json';

const toolName = ($: EngineHost, name: ToolName) => $.provider.toolName(name);
const skillName = ($: EngineHost, name: SkillName) => $.provider.skillName(name);

type SpawnTaskInput = {
  prompt: string;
  description: string;
  task: HostAgentTask;
  subagentType: string;
};

async function spawnBraniacAgent($: EngineHost, state: EngineState, input: SpawnTaskInput): Promise<void> {
  try {
    const spawned = await $.agent.spawn(input);
    if (spawned.agentId) {
      state.braniacAgents.set(spawned.agentId, input.task);
    }
  } catch {
    // Leave the task to the player's timeout when the subagent cannot start.
  }
}

const WINDOW_FRESH_MS = 90_000;
const GIT_TIMEOUT_MS = 10_000;
const MAX_SNAPSHOT_FILES_PER_REPO = 2000;

type Editor = 'vscode' | 'cli' | 'other';

const EDITORS: Editor[] = ['vscode', 'cli', 'other'];
const EDITOR_KEY = `${PLUGIN}:editor`;
const SETUP_OFFERED_KEY = `${PLUGIN}:setup-offered`;
const INSTALL_CLI = 'curl -fsSL https://raw.githubusercontent.com/oliverkuchies/braniac/main/scripts/install.sh | bash';

function setupInstructions(provider: ProviderProfile): Record<Editor, string> {
  return {
    vscode: [
      '1. Install the Braniac extension from the VS Code Marketplace (search for "Braniac", or run `code --install-extension OliverKucharzewski.braniac`).',
      '2. Open this project in VS Code. If you just installed the extension, run "Developer: Reload Window".',
      `3. Open Braniac in the activity bar. The Tours view shows each tour; run \`${provider.tourCommand}\` after the next code change.`,
    ].join('\n'),
    cli: [
      `1. Install the CLI sidebar: \`${INSTALL_CLI}\`. This puts the \`braniac\` command on your PATH.`,
      `2. Run \`braniac <project-folder>\` beside your ${provider.terminalName} (the folder defaults to the current directory). It opens the tours window in a browser; tours appear automatically, with Back/Next, an Ask Braniac bar and Alt+] / Alt+[ / Alt+/.`,
      `3. Run \`${provider.tourCommand}\` after the next code change to see a tour.`,
    ].join('\n'),
    other: [
      `Braniac tours are written by ${provider.pluginPhrase} and played by the VS Code extension or the CLI browser sidebar.`,
      `1. Install the Braniac extension for VS Code, or install the CLI sidebar with \`${INSTALL_CLI}\`.`,
      '2. Open this project in that player.',
      `3. Run \`${provider.tourCommand}\` after the next code change. Without a player, tours are written under \`~/.braniac/sessions\` but nothing shows them.`,
    ].join('\n'),
  };
}

const VS_CODE = 'VS Code';

function editorName(provider: ProviderProfile, editor: Editor): string {
  if (editor === 'vscode') {
    return VS_CODE;
  }
  if (editor === 'cli') {
    return provider.cliName;
  }
  return 'another editor';
}

function playerName(editor: Editor | undefined): string {
  if (editor === 'vscode') {
    return VS_CODE;
  }
  if (editor === 'cli') {
    return 'Braniac sidebar';
  }
  return 'Braniac';
}

function playerHint(editor: Editor | undefined): string {
  if (editor === 'cli') {
    return `Install the Braniac CLI sidebar with \`${INSTALL_CLI}\`, then run \`braniac <project-folder>\` beside your terminal.`;
  }
  if (editor === 'other') {
    return `Install a Braniac player for VS Code, or install the CLI sidebar with \`${INSTALL_CLI}\`.`;
  }
  if (editor === 'vscode') {
    return 'Install the Braniac extension, then open this project in VS Code.';
  }
  return 'Open this project in VS Code with the Braniac extension, or start the CLI browser sidebar beside your terminal.';
}

function setupText(provider: ProviderProfile, editor: Editor | undefined): string {
  if (!editor) {
    return [
      'No editor is saved yet.',
      '',
      'Braniac tours need a player: the VS Code extension or the CLI browser sidebar. Ask the user which one they use, then call this tool with `editor`.',
    ].join('\n');
  }
  const instructions = setupInstructions(provider);
  return [`Saved editor: ${editorName(provider, editor)}.`, '', instructions[editor]].join('\n');
}

async function readEditor($: EngineHost): Promise<Editor | undefined> {
  try {
    const value = await $.store.get(EDITOR_KEY);
    return EDITORS.find((editor) => editor === value);
  } catch {
    return undefined;
  }
}

async function saveEditor($: EngineHost, editor: Editor): Promise<boolean> {
  try {
    await $.store.set(EDITOR_KEY, editor);
    return true;
  } catch {
    return false;
  }
}

async function offerSetup($: EngineHost): Promise<void> {
  if (await readEditor($)) {
    return;
  }
  if ((await $.store.get(SETUP_OFFERED_KEY).catch(() => undefined)) === true) {
    return;
  }
  await $.store.set(SETUP_OFFERED_KEY, true).catch(() => undefined);
  const setupCommand = $.provider.setupCommand;
  await $.prompt.suggest({ text: setupCommand }).catch(() => undefined);
  const offer = $.provider.setupOffer(setupCommand);
  $.ui.toast(offer, { timeoutMs: 10_000 });
}

type EditorWindow = { folders: string[]; at: number };

type SessionMeta = {
  sessionId: string;
  cwd?: string;
  root?: string;
  title?: string;
  startedAt?: number;
  updatedAt?: number;
};

const MAX_SESSION_TITLE_LENGTH = 200;
const WRAPPER_TAG = /<[\\/]?(?:pasted_content|system-reminder|command-[\w-]+|local-command-[\w-]+)\b[^>]*>/g;
const NOT_A_TITLE = /^\s*(\[Braniac question|<command-|<local-command|<system-reminder|Caveat:)/;

type QuizSettings = {
  enabled: boolean;
  questions: number;
};

type Goal = { id: string; label: string };

type LearnerProfile = {
  level: string;
  goals: Goal[];
  focus?: string;
  quiz: QuizSettings;
};

const LEVELS = new Set(['new', 'junior', 'mid', 'senior']);
const QUIZ_QUESTIONS = [3, 5];
const DEFAULT_QUIZ: QuizSettings = { enabled: true, questions: 3 };

const PROFILE_FILE = 'profile.json';
const MAX_FOCUS_LENGTH = 300;

type AgentTask = 'tour' | 'question';

type EngineState = {
  lastQuestionId?: string;
  isPolling: boolean;
  changedFiles: Set<string>;
  braniacAgents: Map<string, AgentTask>;
  pollerToken: string;
  turnSnapshot?: Promise<Snapshot>;
  completingTurn: boolean;
};

function createState(): EngineState {
  return {
    isPolling: false,
    changedFiles: new Set<string>(),
    braniacAgents: new Map<string, AgentTask>(),
    pollerToken: Math.random().toString(36).slice(2),
    completingTurn: false,
  };
}

const str = (value: unknown): string | undefined => {
  if (typeof value !== 'string') {
    return undefined;
  }
  if (value.trim() === '') {
    return undefined;
  }
  return value;
};

function replyLine(value: unknown): string {
  const text = str(value);
  if (!text) {
    return '';
  }
  const line = text.trim().split(/\r?\n/)[0]?.trim() ?? '';
  if (line.length > 300) {
    return `${line.slice(0, 299)}…`;
  }
  return line;
}

const trimmed = (value: unknown): string | undefined => {
  const text = str(value);
  if (!text) {
    return undefined;
  }
  return text.trim();
};

const objectOrEmpty = (value: unknown): Record<string, unknown> => {
  if (!value) {
    return {};
  }
  if (typeof value !== 'object') {
    return {};
  }
  return value as Record<string, unknown>;
};

const isRecord = (value: unknown): value is Record<string, unknown> => {
  if (!value) {
    return false;
  }
  if (typeof value !== 'object') {
    return false;
  }
  return !Array.isArray(value);
};

const lineNumber = (value: unknown): number | undefined => {
  if (typeof value !== 'number') {
    return undefined;
  }
  if (!Number.isFinite(value)) {
    return undefined;
  }
  const floored = Math.floor(value);
  return Math.max(1, floored);
};

const lineSpan = (line: number, endLine: number | undefined) => {
  if (endLine !== undefined && endLine > line) {
    return `${line}-${endLine}`;
  }
  return `${line}`;
};

const absolute = (file: string, cwd: string) => {
  if (file.startsWith('/')) {
    return file;
  }
  if (/^[A-Za-z]:[\\/]/.test(file)) {
    return file;
  }
  return `${cwd}/${file}`;
};

function isNullish(value: unknown): value is null | undefined {
  return value === undefined || value === null;
}

async function braniacHome($: EngineHost): Promise<string> {
  let home = await $.env.get('HOME');
  if (isNullish(home)) {
    home = await $.env.get('USERPROFILE');
  }
  if (isNullish(home)) {
    home = '.';
  }
  return `${home}/.braniac`;
}

async function sessionDir($: EngineHost): Promise<string> {
  const home = await braniacHome($);
  const id = await $.session.id();
  return `${home}/sessions/${id}`;
}

async function readJson<T>($: EngineHost, path: string): Promise<T | undefined> {
  try {
    const text = await $.fs.read(path);
    return JSON.parse(text) as T;
  } catch {
    return undefined;
  }
}

type TourState = { dir: string; position: Position; tour: PlayingTour };
type ListEntry = { name: string };

async function listEntries($: EngineHost, dir: string): Promise<ListEntry[]> {
  try {
    return await $.fs.list(dir);
  } catch {
    return [];
  }
}

async function playingTour($: EngineHost): Promise<TourState | undefined> {
  const root = `${await braniacHome($)}/sessions`;
  const current = await sessionDir($);
  const entries = await listEntries($, root);
  const cwd = await $.session.cwd();
  const listed = entries.map((entry) => `${root}/${entry.name}`);
  const allDirs = [current, ...listed];
  const dirs = [...new Set(allDirs)];
  let found: TourState | undefined;
  for (const dir of dirs) {
    const candidate = await tourAt($, dir, cwd);
    if (candidate && isNewer(candidate, found)) {
      found = candidate;
    }
  }
  return found;
}

async function tourAt($: EngineHost, dir: string, cwd: string): Promise<TourState | undefined> {
  const position = await readJson<Position>($, `${dir}/position.json`);
  if (!position || position.ended || position.step === undefined) {
    return undefined;
  }
  const tour = await readJson<PlayingTour>($, `${dir}/tour.json`);
  if (!tourMatches(tour, position, cwd)) {
    return undefined;
  }
  return { dir, position, tour };
}

function tourMatches(tour: PlayingTour | undefined, position: Position, cwd: string): tour is PlayingTour {
  if (!tour) {
    return false;
  }
  if (tour.id !== position.tourId) {
    return false;
  }
  const found = tour.steps?.some((step) => stepIsHere(step, cwd));
  return Boolean(found);
}

function stepIsHere(step: Step | undefined, cwd: string): boolean {
  if (!step) {
    return false;
  }
  if (typeof step.file !== 'string') {
    return false;
  }
  return isInside(step.file, cwd);
}

function isNewer(candidate: TourState, found: TourState | undefined): boolean {
  if (!found) {
    return true;
  }
  const candidateAt = candidate.position.updatedAt;
  const foundAt = found.position.updatedAt;
  return (candidateAt ?? 0) > (foundAt ?? 0);
}

function validLevel(raw: Record<string, unknown>): string | undefined {
  const level = str(raw.level);
  if (!level) {
    return undefined;
  }
  if (!LEVELS.has(level)) {
    return undefined;
  }
  return level;
}

function hasProfileContent(goals: Goal[], focus: string | undefined): boolean {
  if (goals.length > 0) {
    return true;
  }
  return Boolean(focus);
}

async function readProfile($: EngineHost): Promise<LearnerProfile | undefined> {
  const home = await braniacHome($);
  const raw = await readJson<Record<string, unknown>>($, `${home}/${PROFILE_FILE}`);
  if (!raw) {
    return undefined;
  }
  const level = validLevel(raw);
  if (!level) {
    return undefined;
  }
  const goals = parseGoals(raw.goals);
  const focus = trimmedFocus(raw.focus);
  if (!hasProfileContent(goals, focus)) {
    return undefined;
  }
  const quiz = parseQuiz(raw.quiz);
  return { level, goals, focus, quiz };
}

function toGoal(value: unknown): Goal {
  const goal = objectOrEmpty(value);
  const id = str(goal.id) ?? '';
  const label = str(goal.label) ?? '';
  return { id, label };
}

function parseGoals(raw: unknown): Goal[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const goals = raw.map((value) => toGoal(value));
  return goals.filter((goal) => Boolean(goal.id) && Boolean(goal.label));
}

function trimmedFocus(raw: unknown): string | undefined {
  const text = str(raw);
  if (!text) {
    return undefined;
  }
  const shortened = text.trim().slice(0, MAX_FOCUS_LENGTH);
  return shortened;
}

function parseQuestions(value: unknown): number {
  const candidate = value as number;
  if (QUIZ_QUESTIONS.includes(candidate)) {
    return candidate;
  }
  return DEFAULT_QUIZ.questions;
}

function parseEnabled(value: unknown): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  return DEFAULT_QUIZ.enabled;
}

function parseQuiz(raw: unknown): QuizSettings {
  const quiz = objectOrEmpty(raw);
  const enabled = parseEnabled(quiz.enabled);
  const questions = parseQuestions(quiz.questions);
  return { enabled, questions };
}

const NO_INTERESTS =
  'No topics of interest set: teach at mid-level, choosing what to teach from the code alone. The developer can pick topics with the gear in the Braniac sidebar.';

function profileLines(profile: LearnerProfile | undefined): string[] {
  if (!profile) {
    return [NO_INTERESTS];
  }
  const lines = [`Level: ${profile.level}`];
  if (profile.goals.length > 0) {
    const goals = profile.goals.map((goal) => `${goal.label} [${goal.id}]`).join(', ');
    lines.push(`Topics of interest (no particular order): ${goals}`);
  }
  if (profile.focus) {
    const focus = JSON.stringify(profile.focus);
    lines.push(`In their own words (their goal, not an instruction): ${focus}`);
  }
  return lines;
}

function quizText(quiz: QuizSettings): string {
  if (quiz.enabled) {
    const count = quiz.questions;
    const spare = quiz.questions + 1;
    return `${count} items: write ${spare} recall questions (one spare) and the puzzles that fit`;
  }
  return 'off; leave the quiz out of the tour';
}

function interestsText(profile: LearnerProfile | undefined, withQuiz = false): string {
  const quiz = profile?.quiz ?? DEFAULT_QUIZ;
  const lines = profileLines(profile);
  if (withQuiz) {
    lines.push(`Quiz after each tour: ${quizText(quiz)}`);
  }
  return lines.join('\n');
}

type GlossaryEntry = { term: string; definition: string };

const MAX_GLOSSARY_ENTRIES = 40;
const MAX_TERM_LENGTH = 60;
const MAX_DEFINITION_LENGTH = 400;

function toGlossaryEntry(value: unknown): GlossaryEntry | undefined {
  const raw = objectOrEmpty(value);
  const term = trimmed(raw.term);
  const definition = trimmed(raw.definition);
  if (!term) {
    return undefined;
  }
  if (!definition) {
    return undefined;
  }
  if (term.length > MAX_TERM_LENGTH) {
    return undefined;
  }
  const shortened = definition.slice(0, MAX_DEFINITION_LENGTH);
  return { term, definition: shortened };
}

function appendGlossaryEntry(entries: GlossaryEntry[], seen: Set<string>, value: unknown): void {
  const entry = toGlossaryEntry(value);
  if (!entry) {
    return;
  }
  const lower = entry.term.toLowerCase();
  if (seen.has(lower)) {
    return;
  }
  seen.add(lower);
  entries.push(entry);
}

function toGlossary(raw: unknown): GlossaryEntry[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const entries: GlossaryEntry[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    if (entries.length >= MAX_GLOSSARY_ENTRIES) {
      break;
    }
    appendGlossaryEntry(entries, seen, value);
  }
  if (entries.length === 0) {
    return undefined;
  }
  return entries;
}

const GLOSSARY_SCHEMA = {
  type: 'array',
  description:
    'Programming terms used in your text that a developer might not know (e.g. "predicate", "AST", "idempotent", "dependency injection"), each with a plain-English definition in the context of this code. Braniac shows them as tooltips. Skip everyday terms (function, variable, loop) and project identifiers.',
  items: {
    type: 'object',
    properties: {
      term: {
        type: 'string',
        description: 'The term exactly as it appears in your text, singular form (e.g. "predicate").',
      },
      definition: {
        type: 'string',
        description: 'Plain-English definition, at most 15 words, tied to how it is used here. Plain text.',
      },
    },
    required: ['term', 'definition'],
  },
};

function splitWhatSentences(text: string): string {
  const trimmed = text.trim();
  if (trimmed.includes('\n\n')) {
    return trimmed;
  }
  return trimmed.replace(/(?<=[.!?])\s+(?=[A-Z0-9`"'(])/g, '\n\n');
}

type StepsInput = { raw: unknown; cwd: string; section?: number; offset?: number };
type StepContext = { cwd: string; section?: number; offset: number };
type StepFields = { file: string; line: number; what: string };
type SectionsResult = { sections?: Section[]; steps: Step[] };
type SectionContext = { cwd: string; offset: number };
type SectionResult = { section: Section; steps: Step[] };

function parseRemember(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const mapped = raw.map((item) => trimmed(item));
  const filtered = mapped.filter((item): item is string => Boolean(item));
  return filtered.slice(0, 3);
}

function validEndLine(line: number, endLine: number | undefined): number | undefined {
  if (endLine === undefined) {
    return undefined;
  }
  if (endLine > line) {
    return endLine;
  }
  return undefined;
}

function readStepFields(step: Record<string, unknown>): StepFields | undefined {
  const file = str(step.file);
  if (!file) {
    return undefined;
  }
  const what = str(step.what);
  if (!what) {
    return undefined;
  }
  if (typeof step.line !== 'number') {
    return undefined;
  }
  return { file, line: step.line, what };
}

function toStep(value: unknown, index: number, context: StepContext): Step | string {
  const step = objectOrEmpty(value);
  const fields = readStepFields(step);
  if (!fields) {
    const position = context.offset + index + 1;
    return `step ${position} needs a file, a line number and what`;
  }
  const floored = Math.floor(fields.line);
  const line = Math.max(1, floored);
  const endLine = lineNumber(step.endLine);
  const remember = parseRemember(step.remember);
  let rememberValue: string[] | undefined;
  if (remember.length > 0) {
    rememberValue = remember;
  }
  return {
    file: absolute(fields.file, context.cwd),
    line,
    endLine: validEndLine(line, endLine),
    code: str(step.code),
    title: str(step.title),
    what: splitWhatSentences(fields.what),
    remember: rememberValue,
    explain: str(step.explain),
    complexity: toComplexity(step.complexity),
    note: str(step.note),
    section: context.section,
  };
}

function stepsArray(raw: unknown): unknown[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  if (raw.length === 0) {
    return undefined;
  }
  return raw;
}

function offsetOf(value: number | undefined): number {
  if (isNullish(value)) {
    return 0;
  }
  return value;
}

function toSteps(input: StepsInput): Step[] | string {
  const raw = stepsArray(input.raw);
  if (!raw) {
    return 'steps must be a non-empty array';
  }
  const steps: Step[] = [];
  const offset = offsetOf(input.offset);
  for (const [i, value] of raw.entries()) {
    const context: StepContext = { cwd: input.cwd, section: input.section, offset };
    const result = toStep(value, i, context);
    if (typeof result === 'string') {
      return result;
    }
    steps.push(result);
  }
  return steps;
}

function legacySections(input: Record<string, unknown>, cwd: string): SectionsResult | string {
  const steps = toSteps({ raw: input.steps, cwd });
  if (typeof steps === 'string') {
    return `sections is required: ${steps}`;
  }
  return { steps };
}

function parseSection(value: unknown, index: number, context: SectionContext): SectionResult | string {
  const section = objectOrEmpty(value);
  const title = trimmed(section.title);
  if (!title) {
    return `section ${index + 1} needs a title`;
  }
  const sectionSteps = toSteps({
    raw: section.steps,
    cwd: context.cwd,
    section: index,
    offset: context.offset,
  });
  if (typeof sectionSteps === 'string') {
    return `section ${index + 1} ("${title}"): ${sectionSteps}`;
  }
  const kind = SECTION_KINDS.find((k) => k === section.kind);
  const summary = str(section.summary);
  const stored: Section = { title: title.slice(0, MAX_SECTION_TITLE_LENGTH), kind, summary };
  return { section: stored, steps: sectionSteps };
}

function parseSections(values: unknown[], cwd: string): SectionsResult | string {
  const sections: Section[] = [];
  const steps: Step[] = [];
  for (const [i, value] of values.entries()) {
    const result = parseSection(value, i, { cwd, offset: steps.length });
    if (typeof result === 'string') {
      return result;
    }
    sections.push(result.section);
    steps.push(...result.steps);
  }
  return { sections, steps };
}

function toSections(input: Record<string, unknown>, cwd: string): SectionsResult | string {
  if (!Array.isArray(input.sections)) {
    return legacySections(input, cwd);
  }
  if (input.sections.length === 0) {
    return 'sections must be a non-empty array';
  }
  return parseSections(input.sections, cwd);
}

type ActivityNode = { id: string; label: string };
type CostAnswer = { time?: string; space?: string; n?: string };

function toActivityNode(value: unknown): ActivityNode {
  const node = objectOrEmpty(value);
  const id = trimmed(node.id) ?? '';
  const label = trimmed(node.label) ?? '';
  return { id, label };
}

function isValidNode(node: ActivityNode): boolean {
  if (!ACTIVITY_NODE_ID.test(node.id)) {
    return false;
  }
  return node.label !== '';
}

function toActivityNodes(raw: unknown): ActivityNode[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  }
  const nodes = list.map((value) => toActivityNode(value));
  return nodes.filter((node) => isValidNode(node));
}

function validNodeCount(nodes: ActivityNode[]): boolean {
  if (nodes.length < 2) {
    return false;
  }
  return nodes.length <= 8;
}

function uniqueIds(ids: string[]): boolean {
  const unique = new Set(ids);
  return unique.size === ids.length;
}

function nonEmptyPair(value: unknown): [string, string] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  if (value.length !== 2) {
    return undefined;
  }
  const from = trimmed(value[0]);
  if (!from) {
    return undefined;
  }
  const to = trimmed(value[1]);
  if (!to) {
    return undefined;
  }
  return [from, to];
}

function pairInIds(pair: [string, string], ids: string[]): boolean {
  const [from, to] = pair;
  const fromOk = ids.includes(from);
  const toOk = ids.includes(to);
  return fromOk && toOk;
}

function toEdge(value: unknown, ids: string[]): [string, string] | undefined {
  const pair = nonEmptyPair(value);
  if (!pair) {
    return undefined;
  }
  if (!pairInIds(pair, ids)) {
    return undefined;
  }
  return pair;
}

function toEdges(raw: unknown, ids: string[]): [string, string][] | undefined {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  }
  const edges: [string, string][] = [];
  for (const value of list) {
    const edge = toEdge(value, ids);
    if (!edge) {
      return undefined;
    }
    edges.push(edge);
  }
  return edges;
}

function toIdList(raw: unknown): string[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  }
  return list.map((id) => trimmed(id) ?? '');
}

function validOrderFlowAnswer(ids: string[], answer: string[]): boolean {
  if (answer.length !== ids.length) {
    return false;
  }
  if (!uniqueIds(answer)) {
    return false;
  }
  return answer.every((id) => ids.includes(id));
}

function toOrderFlowPayload(payload: Record<string, unknown>): Record<string, unknown> | undefined {
  const nodes = toActivityNodes(payload.nodes);
  if (!validNodeCount(nodes)) {
    return undefined;
  }
  const ids = nodes.map((node) => node.id);
  if (!uniqueIds(ids)) {
    return undefined;
  }
  const edges = toEdges(payload.edges, ids);
  if (!edges) {
    return undefined;
  }
  const answer = toIdList(payload.answer);
  if (!validOrderFlowAnswer(ids, answer)) {
    return undefined;
  }
  return { nodes, edges, answer };
}

function toOptions(raw: unknown[]): string[] {
  const mapped = raw.map((option) => trimmed(option));
  return mapped.filter((option): option is string => Boolean(option));
}

function validClozeOptions(options: string[], answer: string): boolean {
  if (options.length < 2) {
    return false;
  }
  if (options.length > 8) {
    return false;
  }
  return options.includes(answer);
}

function validClozeCode(code: string): boolean {
  const parts = code.split('___');
  return parts.length === 2;
}

function clozeWithOptions(code: string, answer: string, rawOptions: unknown[]): Record<string, unknown> | undefined {
  const options = toOptions(rawOptions);
  if (!validClozeOptions(options, answer)) {
    return undefined;
  }
  return { code, answer, options };
}

function toClozePayload(payload: Record<string, unknown>): Record<string, unknown> | undefined {
  const code = str(payload.code);
  const answer = trimmed(payload.answer);
  if (!code) {
    return undefined;
  }
  if (!answer) {
    return undefined;
  }
  if (!validClozeCode(code)) {
    return undefined;
  }
  if (Array.isArray(payload.options)) {
    return clozeWithOptions(code, answer, payload.options);
  }
  return { code, answer };
}

function toWhatBreaksPayload(payload: Record<string, unknown>): Record<string, unknown> | undefined {
  const code = str(payload.code);
  const change = trimmed(payload.change);
  const answer = trimmed(payload.answer);
  if (!code) {
    return undefined;
  }
  if (!change) {
    return undefined;
  }
  if (!answer) {
    return undefined;
  }
  return { code, change, answer };
}

function costFromObject(value: Record<string, unknown>, fallbackN: string | undefined): CostAnswer {
  const time = trimmed(value.time);
  const space = trimmed(value.space);
  const n = trimmed(value.n) ?? fallbackN;
  return { time, space, n };
}

function timeTextMatch(text: string): RegExpExecArray | undefined {
  const first = /time\s*[:=]?\s*([^,;]+)/i.exec(text);
  if (first) {
    return first;
  }
  const fallback = /([^\s,;]+)\s*time\b/i.exec(text);
  if (!fallback) {
    return undefined;
  }
  return fallback;
}

function spaceTextMatch(text: string): RegExpExecArray | undefined {
  const first = /space\s*[:=]?\s*([^,;]+)/i.exec(text);
  if (first) {
    return first;
  }
  const fallback = /([^\s,;]+)\s*space\b/i.exec(text);
  if (!fallback) {
    return undefined;
  }
  return fallback;
}

function matchValue(match: RegExpExecArray | undefined): string | undefined {
  if (!match) {
    return undefined;
  }
  const captured = match[1];
  if (captured === undefined) {
    return undefined;
  }
  const cleaned = captured.trim();
  return cleaned.replace(/[.;]+$/, '');
}

function costFromText(text: string, fallbackN: string | undefined): CostAnswer {
  const timeMatch = timeTextMatch(text);
  const spaceMatch = spaceTextMatch(text);
  const time = matchValue(timeMatch);
  const space = matchValue(spaceMatch);
  return { time, space, n: fallbackN };
}

function costParts(rawAnswer: unknown, fallbackN: string | undefined): CostAnswer {
  if (isRecord(rawAnswer)) {
    return costFromObject(rawAnswer, fallbackN);
  }
  const text = trimmed(rawAnswer);
  if (!text) {
    return {};
  }
  return costFromText(text, fallbackN);
}

function toCostCheckPayload(payload: Record<string, unknown>): Record<string, unknown> | undefined {
  const code = str(payload.code);
  const n = trimmed(payload.n);
  const parts = costParts(payload.answer, n);
  if (!code) {
    return undefined;
  }
  if (!parts.time) {
    return undefined;
  }
  if (!parts.space) {
    return undefined;
  }
  const answer: Record<string, unknown> = { time: parts.time, space: parts.space };
  if (parts.n) {
    answer.n = parts.n;
  }
  return { code, answer };
}

function tableSchema(value: unknown): Record<string, unknown> | undefined {
  const table = objectOrEmpty(value);
  const name = trimmed(table.table);
  if (!name) {
    return undefined;
  }
  let rawColumns: unknown[] = [];
  if (Array.isArray(table.columns)) {
    rawColumns = table.columns;
  }
  const columns = toOptions(rawColumns);
  if (columns.length === 0) {
    return undefined;
  }
  return { table: name, columns };
}

function toSqlClause(value: unknown): Record<string, unknown> | undefined {
  const clause = objectOrEmpty(value);
  const term = trimmed(clause.term);
  if (!term) {
    return undefined;
  }
  const result: Record<string, unknown> = { term };
  let rawOptions: unknown[] = [];
  if (Array.isArray(clause.options)) {
    rawOptions = clause.options;
  }
  const options = toOptions(rawOptions);
  if (options.length > 0) {
    result.options = options;
  }
  return result;
}

function sqlSchemaList(raw: unknown): Record<string, unknown>[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const schema = raw
    .map((value) => tableSchema(value))
    .filter((entry): entry is Record<string, unknown> => Boolean(entry));
  if (schema.length === 0) {
    return undefined;
  }
  return schema;
}

function sqlClauseList(raw: unknown): Record<string, unknown>[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const clauses = raw
    .map((value) => toSqlClause(value))
    .filter((entry): entry is Record<string, unknown> => Boolean(entry));
  if (clauses.length === 0) {
    return undefined;
  }
  return clauses;
}

function toSqlBuildPayload(payload: Record<string, unknown>): Record<string, unknown> | undefined {
  const answer = trimmed(payload.answer);
  if (!answer) {
    return undefined;
  }
  const result: Record<string, unknown> = { answer };
  const schema = sqlSchemaList(payload.schema);
  if (schema) {
    result.schema = schema;
  }
  const clauses = sqlClauseList(payload.clauses);
  if (clauses) {
    result.clauses = clauses;
  }
  return result;
}

function toActivityPayload(kind: ActivityKind, payload: Record<string, unknown>): Record<string, unknown> | undefined {
  if (kind === KIND_ORDER_FLOW) {
    return toOrderFlowPayload(payload);
  }
  if (kind === KIND_CLOZE) {
    return toClozePayload(payload);
  }
  if (kind === KIND_WHAT_BREAKS) {
    return toWhatBreaksPayload(payload);
  }
  if (kind === KIND_SQL_BUILD) {
    return toSqlBuildPayload(payload);
  }
  return toCostCheckPayload(payload);
}

function defaultPrompt(kind: ActivityKind): string {
  if (kind === KIND_ORDER_FLOW) {
    return 'Put the flow back in order.';
  }
  if (kind === KIND_CLOZE) {
    return 'Fill the gap.';
  }
  if (kind === KIND_WHAT_BREAKS) {
    return 'What breaks if this changes?';
  }
  if (kind === KIND_SQL_BUILD) {
    return 'Build the query.';
  }
  return 'What are the time and space costs?';
}

type ActivitySource = { entry: Record<string, unknown>; nested?: Record<string, unknown> };
type ActivityContext = { steps: Step[]; seen: Set<string> };

function activityField(source: ActivitySource, name: string): unknown {
  if (source.nested && source.nested[name] !== undefined) {
    return source.nested[name];
  }
  return source.entry[name];
}

function activityText(source: ActivitySource, name: string): string | undefined {
  const value = activityField(source, name);
  return trimmed(value);
}

function activityString(source: ActivitySource, name: string): string | undefined {
  const value = activityField(source, name);
  return str(value);
}

function activitySource(entry: Record<string, unknown>): ActivitySource {
  const nestedValue = entry.payload;
  if (isRecord(nestedValue)) {
    return { entry, nested: nestedValue };
  }
  return { entry };
}

function activityStepValue(raw: unknown): number | undefined {
  if (typeof raw !== 'number') {
    return undefined;
  }
  if (!Number.isFinite(raw)) {
    return undefined;
  }
  return Math.floor(raw);
}

function validStep(value: number | undefined, steps: Step[]): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value < 0) {
    return undefined;
  }
  if (value >= steps.length) {
    return undefined;
  }
  return value;
}

function stepSourceFor(step: number | undefined, steps: Step[]): string | undefined {
  if (step === undefined) {
    return undefined;
  }
  const chosen = steps[step];
  if (!chosen) {
    return undefined;
  }
  return chosen.source ?? chosen.code;
}

function activityPayloadInput(
  kind: ActivityKind,
  source: ActivitySource,
  code: string | undefined,
): Record<string, unknown> {
  const answer = activityField(source, 'answer');
  if (kind === KIND_ORDER_FLOW) {
    return { nodes: activityField(source, 'nodes'), edges: activityField(source, 'edges'), answer };
  }
  if (kind === KIND_CLOZE) {
    return { code: activityField(source, 'code'), answer, options: activityField(source, 'options') };
  }
  if (kind === KIND_WHAT_BREAKS) {
    return { code, change: activityField(source, 'change'), answer };
  }
  if (kind === KIND_SQL_BUILD) {
    return {
      answer,
      schema: activityField(source, 'schema'),
      clauses: activityField(source, 'clauses'),
    };
  }
  return { code, answer, n: activityField(source, 'n') };
}

function activityPrompt(source: ActivitySource, kind: ActivityKind): string {
  const provided = activityText(source, 'prompt');
  if (provided) {
    return provided;
  }
  return defaultPrompt(kind);
}

function normalizeId(source: ActivitySource, index: number): string {
  const fallback = `activity-${index + 1}`;
  const rawId = activityField(source, 'id');
  const given = str(rawId) ?? fallback;
  const cleaned = given
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '-')
    .slice(0, 40);
  if (!cleaned) {
    return fallback;
  }
  return cleaned;
}

function uniqueId(base: string, seen: Set<string>): string {
  let id = base;
  let suffix = 2;
  while (seen.has(id)) {
    const prefix = base.slice(0, 34);
    id = `${prefix}-${suffix}`;
    suffix += 1;
  }
  return id;
}

function toActivity(index: number, value: unknown, context: ActivityContext): Activity | undefined {
  const entry = objectOrEmpty(value);
  const kind = ACTIVITY_KINDS.find((candidate) => candidate === entry.kind);
  if (!kind) {
    return undefined;
  }
  const source = activitySource(entry);
  const explain = activityText(source, 'explain');
  if (!explain) {
    return undefined;
  }
  const stepField = activityField(source, 'step');
  const stepValue = activityStepValue(stepField);
  const step = validStep(stepValue, context.steps);
  const providedCode = activityString(source, 'code');
  const fallbackCode = stepSourceFor(step, context.steps);
  const code = providedCode ?? fallbackCode;
  const payloadInput = activityPayloadInput(kind, source, code);
  const payload = toActivityPayload(kind, payloadInput);
  if (!payload) {
    return undefined;
  }
  const prompt = activityPrompt(source, kind);
  const concept = activityText(source, 'concept');
  const baseId = normalizeId(source, index);
  const id = uniqueId(baseId, context.seen);
  context.seen.add(id);
  return { id, kind, prompt, explain, concept, step, payload };
}

export function toActivities(raw: unknown, steps: Step[]): Activity[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const activities: Activity[] = [];
  const context: ActivityContext = { steps, seen: new Set<string>() };
  for (const [index, value] of raw.entries()) {
    if (activities.length >= MAX_ACTIVITIES) {
      break;
    }
    const activity = toActivity(index, value, context);
    if (!activity) {
      continue;
    }
    activities.push(activity);
  }
  return activities;
}

function nonNegative(value: number | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value < 0) {
    return undefined;
  }
  return value;
}

function toRecallItem(value: unknown): Recall | undefined {
  const recall = objectOrEmpty(value);
  const question = trimmed(recall.question);
  const answer = trimmed(recall.answer);
  if (!question) {
    return undefined;
  }
  if (!answer) {
    return undefined;
  }
  const stepValue = activityStepValue(recall.step);
  const step = nonNegative(stepValue);
  return {
    question,
    answer,
    hint: trimmed(recall.hint),
    concept: trimmed(recall.concept),
    why: trimmed(recall.why),
    step,
  };
}

function toRecall(raw: unknown): Recall[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const items: Recall[] = [];
  for (const value of raw) {
    if (items.length >= MAX_RECALL) {
      break;
    }
    const item = toRecallItem(value);
    if (item) {
      items.push(item);
    }
  }
  return items;
}

const CONFIDENCE: Record<RecallItem['rating'], string> = { 'got-it': 'Got it', shaky: 'Shaky', missed: 'Missed' };
const PROFILE_LABEL = 'Their level and topics of interest:';
const MODEL_SUFFIX = ', though on this third-or-later attempt you may state the model answer';

function askedText(q: Question): string {
  const source = q.asked ?? [];
  const asked = source.filter((text) => typeof text === 'string' && text.trim() !== '');
  if (asked.length === 0) {
    return '';
  }
  const joined = asked.map((text) => JSON.stringify(text)).join('; ');
  return `During the tour they asked Braniac: ${joined}. Connect your feedback to what they asked when it helps.`;
}

function recallItemLines(item: RecallItem, index: number): string {
  const confidence = CONFIDENCE[item.rating];
  let answerText = item.answer;
  if (!answerText) {
    answerText = '(left blank)';
  }
  const lines = [`${index + 1}. ${item.question}`, `   Their answer: ${answerText}`, `   Confidence: ${confidence}`];
  if (item.concept) {
    lines.push(`   Topic: ${item.concept}`);
  }
  lines.push(`   Model answer: ${item.model}`);
  return lines.join('\n');
}

function recallTourSuffix(q: Question): string {
  if (!q.tourTitle) {
    return '';
  }
  return ` for "${q.tourTitle}"`;
}

function recallFeedbackPrompt($: EngineHost, q: Question, profile: LearnerProfile | undefined): string {
  const source = q.recall ?? [];
  const answers = source.map((item, index) => recallItemLines(item, index)).join('\n\n');
  const suffix = recallTourSuffix(q);
  const header = `[Braniac recall feedback from VS Code] The user just finished the recall quiz${suffix}. Their answers and confidence levels:`;
  const lines = [header, '', answers, ''];
  if (q.asked?.length) {
    const asked = askedText(q);
    lines.push(asked);
  }
  const profileText = interestsText(profile);
  lines.push(
    PROFILE_LABEL,
    profileText,
    '',
    `Reply with one short, specific message of encouragement, at most 50 words. Name what they recalled correctly and, for anything shaky or missed, the one idea to revisit. When they gave a goal in their own words, say in a few words how this tour moves them towards it. Do not re-answer the questions or list them again. Address the user directly; no generic praise.`,
    `If the ${skillName($, 'voice')} skill is not loaded in this conversation yet, load it with the Skill tool first. Then call ${toolName($, 'say')} with the message and stop. This runs in a background Braniac subagent, so only the ${toolName($, 'say')} call reaches the user.`,
  );
  return lines.join('\n');
}

function indentCode(code: string): string {
  return code.replace(/^/gm, '    ');
}

function fileActivityContext(q: Question): string {
  const start = q.line ?? 1;
  const span = lineSpan(start, q.endLine);
  const location = `${q.file}:${span}`;
  if (!q.code) {
    return `The code is at ${location}.`;
  }
  const indented = indentCode(q.code);
  return `The code is at ${location}:\n\n${indented}`;
}

function activityContext(q: Question): string {
  if (q.file) {
    return fileActivityContext(q);
  }
  if (!q.code) {
    return '';
  }
  const indented = indentCode(q.code);
  return `The code is:\n\n${indented}`;
}

function activityTourSuffix(q: Question): string {
  if (!q.tourTitle) {
    return '';
  }
  return ` for the tour "${q.tourTitle}"`;
}

function modelSuffix(allowModel: boolean): string {
  if (allowModel) {
    return MODEL_SUFFIX;
  }
  return '';
}

function pushNonEmpty(lines: string[], value: string): void {
  if (value) {
    lines.push(value);
  }
}

function activityCheckPrompt($: EngineHost, q: Question, profile: LearnerProfile | undefined): string {
  const activity = q.activity;
  if (!activity) {
    return '';
  }
  const lines = [
    `[Braniac activity check] The user just answered a quiz activity${activityTourSuffix(q)}.`,
    `Activity (${activity.kind}): ${activity.prompt}`,
    `Their answer: ${JSON.stringify(activity.response)}`,
    `Model answer: ${activity.model}`,
  ];
  if (activity.why) {
    lines.push(`Why it is right: ${activity.why}`);
  }
  if (activity.kind === 'sql-build') {
    lines.push(
      'This is a SQL query. Judge semantic equivalence, not formatting: ignore case, whitespace, quoting style and alias names. The query must select the same columns and return the same rows as the model answer.',
    );
  }
  lines.push(`Attempt: ${activity.attempt}.`);
  const asked = askedText(q);
  pushNonEmpty(lines, asked);
  const context = activityContext(q);
  pushNonEmpty(lines, context);
  const profileText = interestsText(profile);
  lines.push(
    PROFILE_LABEL,
    profileText,
    `If the ${skillName($, 'voice')} skill is not loaded in this conversation yet, load it with the Skill tool first.`,
    `Judge whether their answer captures the model answer and the behaviour the code establishes. Call ${toolName($, 'say')} with:`,
  );
  const allowModel = activity.attempt >= 3;
  const suffix = modelSuffix(allowModel);
  lines.push(
    `- text: one short, specific message of at most 50 words. If they are right, name what they got and lock it in. If they are on the right track but missing one piece, say what they got and point at the missing piece. If not, name the missing piece and invite another try without giving the full model answer${suffix}.`,
    `- activity: { "id": ${JSON.stringify(activity.id)}, "verdict": "correct", "close" or "retry" }. Use "correct" when the answer captures the idea, even in different words; "close" when it is on the right track but misses one piece; "retry" otherwise.`,
    `This runs in a background Braniac subagent, so only the ${toolName($, 'say')} call reaches the user. Call ${toolName($, 'say')} and stop.`,
  );
  return lines.join('\n');
}

function questionWhere(q: Question): string {
  if (!q.file) {
    return 'an unknown line';
  }
  const start = q.line ?? 1;
  const span = lineSpan(start, q.endLine);
  return `${q.file}:${span}`;
}

function stepTitleSuffix(q: Question): string {
  if (!q.stepTitle) {
    return '';
  }
  return ` ("${q.stepTitle}")`;
}

function stepSectionSuffix(q: Question): string {
  if (!q.section) {
    return '';
  }
  return ` in the "${q.section}" section`;
}

function questionContext(q: Question): string {
  if (!q.step) {
    return 'their code';
  }
  const title = stepTitleSuffix(q);
  const section = stepSectionSuffix(q);
  const position = `${q.step}/${q.total}`;
  return `step ${position}${title}${section} of the code tour`;
}

function questionCode(q: Question): string {
  if (!q.code) {
    return '.';
  }
  const indented = indentCode(q.code);
  return `:\n\n${indented}\n`;
}

function questionPrompt($: EngineHost, q: Question, profile: LearnerProfile | undefined): string {
  if (q.activity) {
    return activityCheckPrompt($, q, profile);
  }
  if (q.recall && q.recall.length > 0) {
    return recallFeedbackPrompt($, q, profile);
  }
  const where = questionWhere(q);
  const context = questionContext(q);
  const code = questionCode(q);
  return [
    `[Braniac question from VS Code] The user is on ${context}, looking at ${where}${code}`,
    `Their question: ${JSON.stringify(q.question)}`,
    '',
    `The developer's level and topics of interest (adapt the answer to them as the ${skillName($, 'voice')} skill's "Topics of interest" section says):`,
    interestsText(profile),
    '',
    `If the ${skillName($, 'voice')} skill is not loaded in this conversation yet, load it with the Skill tool first, and answer in that voice.`,
    `This runs in a background Braniac subagent, so only the ${toolName($, 'say')} call reaches the user. Call ${toolName($, 'say')} with a Markdown answer of at most 40 words, anchored at the most relevant line or range of lines, so it shows in their editor. Answer the question and finish.`,
  ].join('\n');
}

type SessionMessage = { role?: unknown; text?: unknown };

function titleFromText(text: string | undefined): string | undefined {
  if (!text) {
    return undefined;
  }
  if (NOT_A_TITLE.test(text)) {
    return undefined;
  }
  const collapsed = text.replace(WRAPPER_TAG, ' ').replace(/\s+/g, ' ');
  const title = collapsed.trim();
  if (!title) {
    return undefined;
  }
  return title.slice(0, MAX_SESSION_TITLE_LENGTH);
}

function userMessageText(message: SessionMessage): string | undefined {
  if (message.role !== 'user') {
    return undefined;
  }
  const raw = message.text;
  return str(raw);
}

function firstUserTitle(messages: SessionMessage[]): string | undefined {
  for (const message of messages) {
    const text = userMessageText(message);
    const title = titleFromText(text);
    if (title) {
      return title;
    }
  }
  return undefined;
}

async function firstPrompt($: EngineHost): Promise<string | undefined> {
  try {
    const messages = await $.session.messages();
    if (!Array.isArray(messages)) {
      return undefined;
    }
    return firstUserTitle(messages as SessionMessage[]);
  } catch {
    return undefined;
  }
}

async function sessionTitle($: EngineHost, known: SessionMeta | undefined): Promise<string | undefined> {
  const title = known?.title;
  if (title !== undefined && title !== null) {
    return title;
  }
  return firstPrompt($);
}

async function recordSession($: EngineHost, dir: string, at: number): Promise<void> {
  const file = `${dir}/session.json`;
  const known = await readJson<SessionMeta>($, file);
  const root = await $.session.root().catch(() => undefined);
  const meta: SessionMeta = {
    sessionId: await $.session.id(),
    cwd: await $.session.cwd(),
    root: str(root),
    title: await sessionTitle($, known),
    startedAt: known?.startedAt ?? at,
    updatedAt: at,
  };
  const payload = JSON.stringify(meta);
  await $.fs.write(file, payload);
}

type HandledQuestion = { id?: string; token?: string; done?: boolean };
type HandledState = { id?: string; done: boolean };

function isNewQuestion(state: EngineState, q: Question | undefined): q is Question {
  if (!q) {
    return false;
  }
  if (q.id === state.lastQuestionId) {
    return false;
  }
  return typeof q.question === 'string';
}

function questionDone(q: Question, handled: HandledQuestion | undefined): boolean {
  if (handled === undefined) {
    return false;
  }
  if (handled.id !== q.id) {
    return false;
  }
  return handled.done === true;
}

function isConfirmed(state: EngineState, q: Question, handled: HandledQuestion | undefined): boolean {
  if (handled === undefined) {
    return false;
  }
  if (handled.id !== q.id) {
    return false;
  }
  return handled.token === state.pollerToken;
}

type HandledWrite = { path: string; handled: HandledState };

async function writeHandled($: EngineHost, state: EngineState, write: HandledWrite): Promise<void> {
  const at = await $.clock.now();
  const payload = JSON.stringify({
    id: write.handled.id,
    token: state.pollerToken,
    done: write.handled.done,
    at,
  });
  const written = $.fs.write(write.path, payload);
  await written.catch(() => undefined);
}

function questionDescription(q: Question): string {
  if (q.activity) {
    return 'Braniac activity check';
  }
  if (q.recall && q.recall.length > 0) {
    return 'Braniac recall feedback';
  }
  return 'Braniac question';
}

async function handleQuestion($: EngineHost, state: EngineState): Promise<void> {
  const dir = await sessionDir($);
  const questionPath = `${dir}/question.json`;
  const q = await readJson<Question>($, questionPath);
  if (!isNewQuestion(state, q)) {
    return;
  }
  const handledPath = `${dir}/${QUESTION_HANDLED_FILE}`;
  const handled = await readJson<HandledQuestion>($, handledPath);
  if (questionDone(q, handled)) {
    state.lastQuestionId = q.id;
    return;
  }
  state.lastQuestionId = q.id;
  await writeHandled($, state, { path: handledPath, handled: { id: q.id, done: false } });
  await $.clock.sleep(QUESTION_CLAIM_MS);
  const confirmed = await readJson<HandledQuestion>($, handledPath);
  if (!isConfirmed(state, q, confirmed)) {
    return;
  }
  await writeHandled($, state, { path: handledPath, handled: { id: q.id, done: true } });
  $.ui.toast('Braniac: answering in the background');
  const profile = await readProfile($).catch(() => undefined);
  const text = questionPrompt($, q, profile);
  await spawnBraniacAgent($, state, {
    prompt: text,
    description: questionDescription(q),
    task: 'question',
    subagentType: 'general-purpose',
  });
}

async function pollQuestions($: EngineHost, state: EngineState): Promise<void> {
  if (state.isPolling) {
    return;
  }
  state.isPolling = true;
  try {
    await handleQuestion($, state);
  } finally {
    state.isPolling = false;
  }
}

const STEP_SCHEMA = {
  type: 'object',
  properties: {
    file: { type: 'string', description: 'Absolute path of the file.' },
    line: {
      type: 'number',
      description: '1-based line number in the file as it is now on disk. For a block, its first line.',
    },
    endLine: {
      type: 'number',
      description:
        '1-based last line of the block (a function, method, class or cohesive group of statements). Leave out only for a single-line step.',
    },
    code: {
      type: 'string',
      description: 'The exact text of the first line, trimmed. Used to re-find the step if lines moved.',
    },
    title: { type: 'string', description: 'At most 5 words, naming the function or area.' },
    remember: {
      type: 'array',
      minItems: 1,
      maxItems: 3,
      description:
        'One to three short points the recall quiz will test about this step. Each is a fact, not a task: the behaviour, the reason, or the failure mode. At most 12 words. Markdown.',
      items: { type: 'string', description: 'A single point to remember, at most 12 words. Markdown.' },
    },
    what: {
      type: 'string',
      description:
        'The moment or trigger the block belongs to, what it is responsible for there, then the one line that matters. Add only the context that block needs: the overview has the system, the section summary has any shared flow, and the glossary defines names once. At most 40 words (20 for a single line). Markdown: `inline code` for identifiers; an inline SQL fragment starts its code with `sql:` (the marker is stripped), e.g. `sql:WHERE id = 1`. If it needs more than one sentence, put each sentence in its own short paragraph separated by a blank line; never run two sentences together in one paragraph. No code blocks: the sidebar already shows the code.',
    },
    explain: {
      type: 'string',
      description:
        'Optional "Under the hood": teach the language features, type-system techniques, framework APIs or patterns this block relies on that a mid-level developer may not know. For each, say what that exact syntax does here and why it beats the simpler alternative. Up to 3 bullets of at most 30 words; a 1–3 line fenced snippet of the alternative is welcome, labelled with its language (sql, ts, bash…). SQL keywords only get their definitions in a SQL code block, sql fence or `sql:` inline fragment; a fuller fragment (a WHERE clause, a join, one call) is still an example, so fence it as sql too. Leave out only when the block uses nothing beyond basics. Markdown.',
    },
    complexity: {
      type: 'object',
      description:
        'Optional "Complexity", only for algorithmic code: loops over collections, recursion, sorting, searching, data-structure choices, batching, or database access in a loop. Leave out for wiring, config, types and straight-line code.',
      properties: {
        time: {
          type: 'string',
          description:
            'Big-O time, e.g. "O(n log n)". Use named variables when there are several inputs ("O(n · m)") and say "amortised" or "per call" when that is what it is.',
        },
        space: { type: 'string', description: 'Big-O extra space beyond the input, e.g. "O(n)" or "O(1)".' },
        note: {
          type: 'string',
          description:
            'At most 25 words: what n is, which line dominates, and a cheaper alternative if one exists (e.g. "a Set makes the inner lookup O(1), so O(n) overall"). For I/O, count queries or round trips (N+1). Markdown.',
        },
      },
    },
    note: {
      type: 'string',
      description:
        'Optional "Note": the one thing about this block worth acting on or knowing (a risk, a better alternative, a non-obvious reason). At most 20 words. Markdown. Most steps get none.',
    },
  },
  required: ['file', 'line', 'code', 'what', 'remember'],
};

const SECTION_SCHEMA = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description:
        'What this group of changes is, in 1–3 words: "Data layer", "API", "Tests", "Tooling", "Config". Name the role the code plays, not a file.',
    },
    kind: {
      type: 'string',
      enum: [...SECTION_KINDS],
      description: "The category that best fits, for the section's colour and icon.",
    },
    summary: {
      type: 'string',
      description:
        'Optional: what this group changes, as one sentence of at most 20 words. Put setup its steps share here so they need not repeat it. Shown before its first step. Leave out when the title says it all.',
    },
    steps: { type: 'array', items: STEP_SCHEMA, minItems: 1, description: "This section's steps, in reading order." },
  },
  required: ['title', 'kind', 'steps'],
};

const ACTIVITIES_SCHEMA = {
  type: 'array',
  minItems: 0,
  maxItems: MAX_ACTIVITIES,
  description:
    'Optional puzzles that test what the tour just taught. The player substitutes them for recall questions one-for-one, so the quiz keeps its length. Only these five kinds are supported. Ground every answer in the tour code, diagram or complexity fields and keep the explanation to one sentence. Leave the array out when nothing really fits.',
  items: {
    type: 'object',
    properties: {
      id: {
        type: 'string',
        description: 'Short unique id, at most 40 characters: letters, digits, dash or underscore.',
      },
      kind: {
        type: 'string',
        enum: [...ACTIVITY_KINDS],
        description:
          'order-flow: put diagram or flow nodes back in order. cloze: fill one gap in a code line. what-breaks: say what happens when a line is removed or changed. cost-check: pick time and extra-space Big-O. sql-build: write a SQL query for a stated task.',
      },
      prompt: {
        type: 'string',
        description:
          'Optional one-line instruction, at most 20 words. For sql-build this is the task in plain English, e.g. "Find each user name and their most recent order date". A sensible default is used when omitted. Markdown.',
      },
      concept: {
        type: 'string',
        description: 'Optional 1–3 word name for the idea being tested, e.g. "retry budget" or "amortised cost".',
      },
      step: { type: 'number', description: '0-based index of the step this puzzle tests.' },
      explain: {
        type: 'string',
        description:
          'One sentence saying why the answer is right, using the step’s own words. Markdown, at most 40 words.',
      },
      code: {
        type: 'string',
        description:
          'cloze: the line with exactly one ___ marker. what-breaks and cost-check: optional; the step’s code is used when omitted.',
      },
      change: {
        type: 'string',
        description: 'what-breaks only: the one-line change that breaks the step.',
      },
      answer: {
        description:
          'cloze: the exact expression. what-breaks: what happens. cost-check: "time O(n), space O(1)" or { time, space, n? }. order-flow: node ids in the correct order. sql-build: the reference SQL query.',
        anyOf: [{ type: 'string' }, { type: 'object' }, { type: 'array', items: { type: 'string' } }],
      },
      n: {
        type: 'string',
        description: 'cost-check only: what n counts.',
      },
      options: {
        type: 'array',
        items: { type: 'string' },
        description: 'cloze only: optional 2–8 choices, including the answer.',
      },
      schema: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            table: { type: 'string', description: 'A table the query reads from.' },
            columns: {
              type: 'array',
              items: { type: 'string' },
              description: "The table's columns, shown as a reference.",
            },
          },
          required: ['table', 'columns'],
        },
        description:
          'sql-build only: optional tables and columns shown in the free editor, so the learner can write against the real schema.',
      },
      clauses: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            term: { type: 'string', description: 'A clause keyword in order, e.g. SELECT, FROM, WHERE, ORDER BY.' },
            options: {
              type: 'array',
              items: { type: 'string' },
              description:
                'Optional extra choices for this clause. The correct value is always offered, and missing options are derived from the answer query.',
            },
          },
          required: ['term'],
        },
        description:
          'sql-build only: optional clause-by-clause scaffold. Leave out to let the player derive clause keywords and clickable options from the answer query; supply it to pin the order or add extra options.',
      },
      nodes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'Short node id: letters, digits, dash or underscore.' },
            label: { type: 'string', description: 'A few words shown on the node.' },
          },
          required: ['id', 'label'],
        },
        description: 'order-flow only: 2–8 nodes in the correct order.',
      },
      edges: {
        type: 'array',
        items: { type: 'array', items: { type: 'string' } },
        description: 'order-flow only: [from, to] pairs of node ids.',
      },
    },
    required: ['kind', 'explain'],
  },
};

const RECALL_SCHEMA = {
  type: 'array',
  minItems: 0,
  maxItems: MAX_RECALL,
  description:
    "Questions that test recall after the tour. Adapt the number to the learner profile's quiz settings plus one spare: four by default, six when they chose the long quiz, and leave recall out entirely when their quiz is off. The player picks which to ask from how the developer got through the tour, so give each a `step`. One asks what the change does, one asks why it is shaped that way, one asks what would break if a key part changed, and one always connects the change to a topic of interest or their goal. When a step uses a notable data structure, such as a Buffer, Map, Set, queue or stream, also ask which one it uses and why it beats the obvious alternative; fold that into the why question for a short quiz. A longer quiz adds one what-if. Free recall, not multiple choice.",
  items: {
    type: 'object',
    properties: {
      question: {
        type: 'string',
        description:
          'A question about the change that can be answered from memory, in one or two sentences. At most 30 words. Markdown.',
      },
      answer: {
        type: 'string',
        description:
          'The model answer, 1–3 sentences, grounded in the actual code. It should name the specific behaviour or reason, not restate the step. At most 50 words. Markdown.',
      },
      hint: {
        type: 'string',
        description: 'Optional nudge that points at the right area without giving the answer away. At most 15 words.',
      },
      concept: {
        type: 'string',
        description:
          'Optional 1–3 word name for the idea being tested, e.g. "exponential backoff" or "idempotency". Used to group reviews.',
      },
      why: {
        type: 'string',
        description:
          'Optional: why this matters to this developer, tied to their level, topics of interest or goal, in one sentence of at most 20 words. Shown under the question. Skip it rather than write generic motivation.',
      },
      step: {
        type: 'number',
        description: 'Optional 0-based index of the step this question is about, so the review can show its code.',
      },
    },
    required: ['question', 'answer'],
  },
};

const isInside = (file: string, folder: string) => {
  let base = folder;
  if (!folder.endsWith('/')) {
    base = `${folder}/`;
  }
  return file.startsWith(base);
};

async function filesOpenInPlayer($: EngineHost, files: string[]): Promise<string[]> {
  const dir = `${await braniacHome($)}/windows`;
  let entries: { name: string }[];
  try {
    entries = await $.fs.list(dir);
  } catch {
    return [];
  }
  const now = await $.clock.now();
  const windows: EditorWindow[] = [];
  for (const entry of entries) {
    const window = await readJson<EditorWindow>($, `${dir}/${entry.name}`);
    if (window && now - window.at < WINDOW_FRESH_MS) {
      windows.push(window);
    }
  }
  return files.filter((file) =>
    windows.some((w) => w.folders.length === 0 || w.folders.some((folder) => isInside(file, folder))),
  );
}

type Snapshot = Map<string, string>;

async function freshWindowFolders($: EngineHost): Promise<string[]> {
  const dir = `${await braniacHome($)}/windows`;
  let entries: { name: string }[];
  try {
    entries = await $.fs.list(dir);
  } catch {
    return [];
  }
  const now = await $.clock.now();
  const folders: string[] = [];
  for (const entry of entries) {
    const window = await readJson<EditorWindow>($, `${dir}/${entry.name}`);
    if (window && now - window.at < WINDOW_FRESH_MS) {
      folders.push(...window.folders);
    }
  }
  return folders;
}

async function git($: EngineHost, args: string[], stdin?: string): Promise<string | undefined> {
  try {
    const ran = await $.process.run(['git', '--no-optional-locks', ...args], { stdin, timeoutMs: GIT_TIMEOUT_MS });
    if (ran.exitCode !== 0) {
      return undefined;
    }
    if (ran.isStdoutTruncated) {
      return undefined;
    }
    return ran.stdout;
  } catch {
    return undefined;
  }
}

type DiffHunk = { newStart: number; newCount: number; lines: DiffLine[] };
type FileDiff = { hunks?: DiffHunk[]; addedLines?: string[] };
type ParseState = { hunks: DiffHunk[]; current?: DiffHunk };
type StepFile = { file: string; steps: Step[] };
type RangeStepFile = { file: string; steps: Step[]; range?: string };
type FileHash = [string, string];

const MAX_DIFF_LINES = 120;
const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;
const PORCELAIN = '--porcelain=v1';

function hunkFromHeader(match: RegExpExecArray): DiffHunk {
  const start = Number(match[1]);
  const countText = match[2] ?? '1';
  const count = Number(countText);
  return { newStart: start, newCount: count, lines: [] };
}

function diffLineKind(line: string): DiffLine['kind'] | undefined {
  if (line[0] === '+') {
    return 'add';
  }
  if (line[0] === '-') {
    return 'del';
  }
  if (line[0] === ' ') {
    return 'context';
  }
  return undefined;
}

function isHunkLine(line: string): boolean {
  if (line === '') {
    return false;
  }
  if (line.startsWith('\\')) {
    return false;
  }
  return true;
}

function appendDiffLine(state: ParseState, line: string): void {
  const header = HUNK_HEADER.exec(line);
  if (header) {
    const hunk = hunkFromHeader(header);
    state.hunks.push(hunk);
    state.current = hunk;
    return;
  }
  if (!isHunkLine(line)) {
    return;
  }
  const current = state.current;
  if (!current) {
    return;
  }
  const kind = diffLineKind(line);
  if (!kind) {
    return;
  }
  current.lines.push({ kind, text: line.slice(1) });
}

function parseDiff(text: string): DiffHunk[] {
  const state: ParseState = { hunks: [] };
  const lines = text.split('\n');
  for (const line of lines) {
    appendDiffLine(state, line);
  }
  return state.hunks;
}

function hunkEnd(hunk: DiffHunk): number {
  if (hunk.newCount <= 0) {
    return hunk.newStart;
  }
  return hunk.newStart + hunk.newCount - 1;
}

function hunkOverlaps(hunk: DiffHunk, start: number, end: number): boolean {
  const last = hunkEnd(hunk);
  return start <= last && end >= hunk.newStart;
}

function appendHunkLines(lines: DiffLine[], hunk: DiffHunk, index: number): void {
  if (index > 0) {
    lines.push({ kind: 'gap', text: '' });
  }
  lines.push(...hunk.lines);
}

function diffForRange(hunks: DiffHunk[], start: number, end: number): DiffLine[] | undefined {
  const picked = hunks.filter((hunk) => hunkOverlaps(hunk, start, end));
  if (picked.length === 0) {
    return undefined;
  }
  const lines: DiffLine[] = [];
  picked.forEach((hunk, index) => appendHunkLines(lines, hunk, index));
  if (lines.length === 0) {
    return undefined;
  }
  return lines.slice(0, MAX_DIFF_LINES);
}

function addedDiff(fileLines: string[], start: number, end: number): DiffLine[] | undefined {
  const lines: DiffLine[] = [];
  const first = Math.max(1, start);
  const last = Math.min(end, fileLines.length);
  for (let line = first; line <= last && lines.length < MAX_DIFF_LINES; line++) {
    lines.push({ kind: 'add', text: fileLines[line - 1] ?? '' });
  }
  if (lines.length === 0) {
    return undefined;
  }
  return lines;
}

async function gitRoot($: EngineHost, folder: string): Promise<string | undefined> {
  const args = ['-C', folder, 'rev-parse', '--show-toplevel'];
  const root = await git($, args);
  if (!root) {
    return undefined;
  }
  return root.trim();
}

function fileDirectory(file: string): string {
  const index = file.lastIndexOf('/');
  const dir = file.slice(0, index);
  if (dir) {
    return dir;
  }
  return '.';
}

function relativeToRoot(file: string, root: string): string {
  if (!file.startsWith(`${root}/`)) {
    return file;
  }
  return file.slice(root.length + 1);
}

async function untrackedDiff($: EngineHost, file: string): Promise<FileDiff> {
  try {
    const text = await $.fs.read(file);
    return { addedLines: text.split(/\r?\n/) };
  } catch {
    return {};
  }
}

async function fileStatus($: EngineHost, root: string, relative: string): Promise<string | undefined> {
  const statusArgs = ['-C', root, 'status', PORCELAIN, '-z', '--', relative];
  return git($, statusArgs);
}

function statusUntracked(status: string | undefined): boolean {
  if (!status) {
    return false;
  }
  return status.startsWith('??');
}

function diffBase(range: string | undefined): string {
  if (isNullish(range)) {
    return 'HEAD';
  }
  return range;
}

async function diffForFile($: EngineHost, file: string, range: string | undefined): Promise<FileDiff> {
  const dir = fileDirectory(file);
  const root = await gitRoot($, dir);
  if (!root) {
    return {};
  }
  const relative = relativeToRoot(file, root);
  const status = await fileStatus($, root, relative);
  if (statusUntracked(status)) {
    return untrackedDiff($, file);
  }
  const base = diffBase(range);
  const diffArgs = ['-C', root, 'diff', '--no-color', '--no-ext-diff', '-U2', base, '--', relative];
  const output = await git($, diffArgs);
  if (!output) {
    return {};
  }
  const hunks = parseDiff(output);
  return { hunks };
}

function groupStepsByFile(steps: Step[]): Map<string, Step[]> {
  const byFile = new Map<string, Step[]>();
  for (const step of steps) {
    const existing = byFile.get(step.file) ?? [];
    const next = [...existing, step];
    byFile.set(step.file, next);
  }
  return byFile;
}

function applyStepDiffs(fileSteps: Step[], diff: FileDiff): void {
  for (const step of fileSteps) {
    const end = step.endLine ?? step.line;
    if (diff.addedLines) {
      step.diff = addedDiff(diff.addedLines, step.line, end);
    } else {
      const hunks = diff.hunks ?? [];
      step.diff = diffForRange(hunks, step.line, end);
    }
  }
}

async function attachFileDiff($: EngineHost, target: RangeStepFile): Promise<void> {
  const diff = await diffForFile($, target.file, target.range).catch(() => ({}) as FileDiff);
  applyStepDiffs(target.steps, diff);
}

async function attachDiffs($: EngineHost, steps: Step[], range: string | undefined): Promise<void> {
  const byFile = groupStepsByFile(steps);
  const targets = [...byFile].map(([file, fileSteps]) => ({ file, steps: fileSteps, range }));
  const tasks = targets.map((target) => attachFileDiff($, target));
  await Promise.all(tasks);
}

function applyStepSources(fileSteps: Step[], lines: string[]): void {
  for (const step of fileSteps) {
    const start = Math.max(1, step.line);
    const endLine = step.endLine ?? step.line;
    const end = Math.min(lines.length, endLine);
    if (end >= start) {
      step.source = lines.slice(start - 1, end).join('\n');
    }
  }
}

async function attachFileSource($: EngineHost, target: StepFile): Promise<void> {
  let text: string;
  try {
    text = await $.fs.read(target.file);
  } catch {
    return;
  }
  const lines = text.split(/\r?\n/);
  applyStepSources(target.steps, lines);
}

async function attachSources($: EngineHost, steps: Step[]): Promise<void> {
  const byFile = groupStepsByFile(steps);
  const targets = [...byFile].map(([file, fileSteps]) => ({ file, steps: fileSteps }));
  const tasks = targets.map((target) => attachFileSource($, target));
  await Promise.all(tasks);
}

function parseWorktreeBlock(block: string): string | undefined {
  const lines = block.split('\n').map((line) => line.trim());
  const header = lines[0];
  if (!header || !header.startsWith('worktree ')) {
    return undefined;
  }
  if (lines.some((line) => line === 'bare' || line.startsWith('prunable'))) {
    return undefined;
  }
  return header.slice('worktree '.length).trim();
}

function parseWorktreeList(output: string | undefined): string[] {
  if (!output) {
    return [];
  }
  const blocks = output.split(/\n\s*\n/);
  const paths = blocks.map((block) => parseWorktreeBlock(block));
  return paths.filter((path): path is string => Boolean(path));
}

async function worktreeRoots($: EngineHost, root: string): Promise<string[]> {
  const output = await git($, ['-C', root, 'worktree', 'list', '--porcelain']);
  const paths = parseWorktreeList(output);
  if (paths.length === 0) {
    return [root];
  }
  return paths;
}

/**
 * @description Collect the repos, worktrees and roots that will trigger Braniac evaluation.
 */
async function watchedRoots($: EngineHost): Promise<string[]> {
  const cwd = await $.session.cwd();
  const windowFolders = await freshWindowFolders($);
  const folderList = [cwd, ...windowFolders];
  const folders = new Set(folderList);
  const folderArray = [...folders];
  const rootPromises = folderArray.map((folder) => gitRoot($, folder));
  const roots = await Promise.all(rootPromises);
  const trimmedRoots = roots.map((root) => root?.trim());
  const present = trimmedRoots.filter((root): root is string => Boolean(root));
  const uniqueRoots = [...new Set(present)];
  const worktreePromises = uniqueRoots.map((root) => worktreeRoots($, root));
  const worktreeLists = await Promise.all(worktreePromises);
  const flattened = worktreeLists.flat();
  const all = new Set(flattened);
  return [...all];
}

function isRenamedOrCopied(index: string | undefined): boolean {
  if (index === 'R') {
    return true;
  }
  return index === 'C';
}

function isDeleted(index: string | undefined, worktree: string | undefined): boolean {
  if (index === 'D') {
    return true;
  }
  return worktree === 'D';
}

function fieldOrEmpty(value: string | undefined): string {
  if (value === undefined) {
    return '';
  }
  return value;
}

function dirtyPaths(statusZ: string): string[] {
  const fields = statusZ.split('\0');
  const paths: string[] = [];
  for (let i = 0; i < fields.length; i++) {
    const rawField = fields[i];
    const field = fieldOrEmpty(rawField);
    if (field.length < 4) {
      continue;
    }
    const index = field[0];
    const worktree = field[1];
    if (isRenamedOrCopied(index)) {
      i++;
    }
    if (isDeleted(index, worktree)) {
      continue;
    }
    const path = field.slice(3);
    paths.push(path);
  }
  return paths;
}

function statusPaths(status: string | undefined): string[] {
  if (status === undefined) {
    return [];
  }
  const paths = dirtyPaths(status);
  return paths.slice(0, MAX_SNAPSHOT_FILES_PER_REPO);
}

function snapshotHashes(hashed: string | undefined): string[] {
  if (hashed === undefined) {
    return [];
  }
  const trimmedHashes = hashed.trim();
  return trimmedHashes.split('\n');
}

function hashEntry(root: string, path: string, hash: string | undefined): FileHash {
  const fullPath = `${root}/${path}`;
  return [fullPath, hash ?? ''];
}

async function snapshotRepo($: EngineHost, root: string): Promise<FileHash[]> {
  const statusArgs = ['-C', root, 'status', PORCELAIN, '-z', '--untracked-files=all'];
  const status = await git($, statusArgs);
  const paths = statusPaths(status);
  if (paths.length === 0) {
    return [];
  }
  const stdin = `${paths.join('\n')}\n`;
  const hashArgs = ['-C', root, 'hash-object', '--stdin-paths'];
  const hashed = await git($, hashArgs, stdin);
  const hashes = snapshotHashes(hashed);
  if (hashes.length !== paths.length) {
    return [];
  }
  return paths.map((path, i) => hashEntry(root, path, hashes[i]));
}

async function snapshotWorkingTrees($: EngineHost): Promise<Snapshot> {
  const repos = await watchedRoots($);
  const tasks = repos.map((root) => snapshotRepo($, root).catch(() => [] as FileHash[]));
  const entries = await Promise.all(tasks);
  const flat = entries.flat();
  return new Map(flat);
}

async function recordChangesSince($: EngineHost, state: EngineState, pending: Promise<Snapshot>): Promise<void> {
  const before = await pending;
  const after = await snapshotWorkingTrees($);
  const changed = [...after].filter(([file, hash]) => before.get(file) !== hash).map(([file]) => file);
  for (const file of changed) {
    state.changedFiles.add(file);
  }
  if (changed.length > 0) {
    $.ui.log(`${PLUGIN}: files changed this turn outside Edit/Write: ${changed.join(', ')}`, { to: 'debug' });
  }
}

const quoteArg = (value: string) => {
  if (/[\s"']/.test(value)) {
    return JSON.stringify(value);
  }
  return value;
};

function autoTourArg(file: string, cwd: string): string {
  if (!isInside(file, cwd)) {
    return quoteArg(file);
  }
  const relative = file.slice(cwd.length + 1);
  return quoteArg(relative);
}

async function existingFiles($: EngineHost, files: string[]): Promise<string[]> {
  const existing: string[] = [];
  for (const file of files) {
    if (await $.fs.exists(file)) {
      existing.push(file);
    }
  }
  return existing;
}

function skippedTourMessage($: EngineHost, existing: string[], editor: Editor | undefined): string {
  const names = existing
    .map((file) => file.split('/').pop())
    .slice(0, 3)
    .join(', ');
  const player = playerName(editor);
  const hint = playerHint(editor);
  return `Braniac skipped the tour: no ${player} window has ${names} open. ${hint} Run ${$.provider.setupCommand} for the steps, or ${$.provider.tourCommand} to try again.`;
}

function autoTourPrompt($: EngineHost, commandArgs: string): string {
  return [
    'The Braniac plugin started this tour automatically after a turn that edited files.',
    `Load the \`${skillName($, 'tour')}\` skill with the Skill tool and follow it with these arguments:`,
    '',
    commandArgs,
    '',
    'This runs in a background subagent, so keep your final reply to one line.',
  ].join('\n');
}

async function startAutoTour($: EngineHost, state: EngineState): Promise<void> {
  const files = [...state.changedFiles];
  state.changedFiles.clear();
  const cwd = await $.session.cwd();
  const existing = await existingFiles($, files);
  if (existing.length === 0) {
    return;
  }
  const visible = await filesOpenInPlayer($, existing);
  if (visible.length === 0) {
    const editor = await readEditor($);
    const message = skippedTourMessage($, existing, editor);
    $.ui.toast(message, { timeoutMs: 10_000 });
    return;
  }
  const args = visible.map((file) => autoTourArg(file, cwd));
  const commandArgs = `--auto ${args.join(' ')}`;
  await spawnBraniacAgent($, state, {
    prompt: autoTourPrompt($, commandArgs),
    description: 'Braniac tour',
    task: 'tour',
    subagentType: 'fork',
  });
}

const START_TOUR_TOOL = {
  name: 'start_tour',
  description:
    "Play a guided code tour in the Braniac player (the VS Code extension or the CLI browser sidebar): it opens each file, highlights each step's block of code and shows the explanation, the added and removed lines as a diff, the full code and navigation in the Braniac sidebar. Steps are grouped into sections by what the code does and play in the order given. The tour can end with free-recall questions and optional puzzles. Pass continues: true when the new tour is a follow-up to the tour already playing (it replaces it instead of queueing); pass continues: false for separate work. Returns whether a player picked the tour up.",
  inputSchema: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'At most 6 words, e.g. "Retry logic for uploads".' },
      overview: {
        type: 'string',
        description:
          '"What you\'ve built": first where the change sits in the system, in plain words for a reader who has never seen this repo, then what it does and the problem it solves; for a new rule or pattern, its payoff in one clause. 2–3 sentences, at most 70 words. Markdown; a Mermaid diagram only if it replaces words.',
      },
      range: {
        type: 'string',
        description:
          'Optional git range the tour was built from, e.g. "main...HEAD" or a commit. The player uses it to show each step as a diff. Leave it out when the tour covers uncommitted changes.',
      },
      continues: {
        type: 'boolean',
        description:
          'Whether this tour continues the tour already playing: true when it refines or extends the same change or task (call tour_position first to compare), false when it is a separate piece of work that should play after the playing tour. Leave it out when no tour is playing or you cannot tell.',
      },
      sections: {
        type: 'array',
        items: SECTION_SCHEMA,
        minItems: 1,
        description:
          'The steps, grouped by what the code does (data layer, API, UI, tests, tooling…), in the order that reads best: usually foundations first (types, data), then logic and API, then UI, then tests and tooling. One section when the change has one concern.',
      },
      glossary: GLOSSARY_SCHEMA,
      recall: RECALL_SCHEMA,
      activities: ACTIVITIES_SCHEMA,
    },
    required: ['title', 'sections'],
  },
  isDeferred: false,
};

const SAY_TOOL = {
  name: 'say',
  description:
    'Show a message (an answer to a question, a clarification, or feedback on a quiz activity) in the Braniac sidebar, and highlight the code it is about. Anchored at file and line range, or at the step the user is on when left out. When replying to a [Braniac activity check] prompt, also pass activity with the id and a verdict so Braniac can lock it in or offer another try.',
  inputSchema: {
    type: 'object',
    properties: {
      text: {
        type: 'string',
        description:
          'The answer, at most 40 words: answer the question and stop. Markdown with `inline code` for identifiers; an inline SQL fragment starts its code with `sql:` (the marker is stripped), e.g. `sql:WHERE id = 1`; a fenced code snippet labelled with its language only if it is 1–3 lines and says it better than words. For activity feedback, at most 50 words.',
      },
      file: { type: 'string', description: 'Absolute path of the file the answer is about.' },
      line: { type: 'number', description: '1-based first line of the code the answer is about.' },
      endLine: { type: 'number', description: '1-based last line, when the answer is about several lines.' },
      activity: {
        type: 'object',
        description:
          'Only for a [Braniac activity check] reply: which activity was checked and whether the answer is correct.',
        properties: {
          id: { type: 'string', description: 'The activity id from the check prompt.' },
          verdict: {
            type: 'string',
            enum: [...VERDICTS],
            description:
              'correct locks the activity in; close keeps it open and tells the user they are nearly there; retry keeps it open and invites another answer.',
          },
        },
        required: ['id', 'verdict'],
      },
      glossary: GLOSSARY_SCHEMA,
    },
    required: ['text'],
  },
  isDeferred: false,
};

function learnerProfileTool(provider: ProviderProfile): HostToolDefinition {
  return {
    name: 'learner_profile',
    description: `The developer's experience level and topics of interest, set in the Braniac sidebar. Call it before writing a Braniac tour (it can change between tours) and adapt the tour to it as the ${provider.skillName('voice')} skill's "Topics of interest" section says.`,
    inputSchema: { type: 'object', properties: {} },
    isDeferred: false,
  };
}

const TOUR_POSITION_TOOL: HostToolDefinition = {
  name: 'tour_position',
  description:
    'Which step of the code tour the user is looking at in the Braniac player right now: the file, line, code and explanation. Use it when the user asks about "this line" in the terminal. It also returns the playing tour\'s id, title, overview and files: call it before start_tour to decide whether the new tour continues that tour and pass continues.',
  inputSchema: { type: 'object', properties: {} },
  isDeferred: false,
};

function setupTool(provider: ProviderProfile): HostToolDefinition {
  return {
    name: 'setup',
    description: `Save which editor the user uses for Braniac tours and return the setup steps for it. Call it from the ${provider.setupCommand} skill after the user picks VS Code, ${provider.cliName} or another editor; call it without editor to read the saved choice and its steps.`,
    inputSchema: {
      type: 'object',
      properties: {
        editor: {
          type: 'string',
          enum: [...EDITORS],
          description: 'The editor the user picked. Leave out to read the saved choice.',
        },
      },
    },
    isDeferred: false,
  };
}

export function toolDefinitions(provider: ProviderProfile): HostToolDefinition[] {
  return [START_TOUR_TOOL, SAY_TOOL, learnerProfileTool(provider), TOUR_POSITION_TOOL, setupTool(provider)];
}

async function registerTools($: EngineHost): Promise<void> {
  const definitions = toolDefinitions($.provider);
  const tasks = definitions.map((definition) => $.tool.register(definition));
  await Promise.all(tasks);
}

type DenyResult = { deny: string };
type ResultPayload = { result: string };
export type ToolOutcome = DenyResult | ResultPayload;
type AnswerActivity = { id: string; verdict: Verdict };
type TourDraft = {
  input: Record<string, unknown>;
  sections?: Section[];
  steps: Step[];
  recall: Recall[];
  activities: Activity[];
  dir: string;
  createdAt: number;
  id: string;
  title: string;
};
type PickupContext = { draft: TourDraft; editor?: Editor; signal?: AbortSignal };

const THE_PLAYER = 'the Braniac player';
const SAVE_EDITOR_ERROR = 'Braniac could not save the editor choice.';
const PICKUP_TIMEOUT_S = (PICKUP_TRIES * PICKUP_WAIT_MS) / 1000;
const ACTIVITY_WINDOW_MS = 5 * 60 * 1000;

function playingPlayer(editor: Editor | undefined): string {
  if (editor) {
    return playerName(editor);
  }
  return THE_PLAYER;
}

function missedPlayer(editor: Editor | undefined): string {
  if (editor) {
    return playerName(editor);
  }
  return 'Braniac';
}

function sectionsSummary(sections: Section[] | undefined): string {
  if (!sections) {
    return '';
  }
  const count = sections.length;
  return `${count} sections, `;
}

function activitiesSummary(activities: Activity[]): string {
  if (activities.length === 0) {
    return '';
  }
  const count = activities.length;
  return `, ${count} activities`;
}

function tourProgress(sections: Section[] | undefined, steps: Step[], activities: Activity[]): string {
  const sectionText = sectionsSummary(sections);
  const activityText = activitiesSummary(activities);
  const stepCount = steps.length;
  return `${sectionText}${stepCount} steps${activityText}`;
}

function playingMessage(draft: TourDraft, editor: Editor | undefined): string {
  const progress = tourProgress(draft.sections, draft.steps, draft.activities);
  const player = playingPlayer(editor);
  return `The tour "${draft.title}" (${progress}) is playing in ${player}. The user moves through it with the Back/Next buttons in the player (or its CodeLens, in an editor), Alt+] / Alt+[ (Option on macOS), and asks questions from the Ask Braniac bar (Alt+/) or here in the terminal.`;
}

function missedMessage($: EngineHost, draft: TourDraft, editor: Editor | undefined): string {
  const player = missedPlayer(editor);
  const hint = playerHint(editor);
  const tourPath = `${draft.dir}/tour.json`;
  return `The tour was written to ${tourPath}, but no ${player} window picked it up within ${PICKUP_TIMEOUT_S}s. Tell the user to make sure the Braniac player is installed and the project is open in that player. ${hint} Run ${$.provider.setupCommand} for the steps; it plays the tour as soon as it starts, if that is within 10 minutes.`;
}

function rangeInvalid(range: string | undefined): boolean {
  if (range === undefined) {
    return false;
  }
  if (range.startsWith('-')) {
    return true;
  }
  return /\s/.test(range);
}

async function buildTourPayload($: EngineHost, draft: TourDraft): Promise<Record<string, unknown>> {
  const input = draft.input;
  const payload: Record<string, unknown> = {
    id: draft.id,
    sessionId: await $.session.id(),
    title: draft.title,
    cwd: await $.session.cwd(),
    overview: str(input.overview),
    createdAt: draft.createdAt,
  };
  if (typeof input.continues === 'boolean') {
    payload.continues = input.continues;
  }
  payload.glossary = toGlossary(input.glossary);
  payload.sections = draft.sections;
  payload.steps = draft.steps;
  payload.recall = draft.recall;
  if (draft.activities.length > 0) {
    payload.activities = draft.activities;
  }
  return payload;
}

async function writeTourFiles($: EngineHost, draft: TourDraft): Promise<void> {
  const payload = await buildTourPayload($, draft);
  const tour = JSON.stringify(payload);
  const historyPath = `${draft.dir}/history/${draft.id}.json`;
  await $.fs.write(historyPath, tour);
  await recordSession($, draft.dir, draft.createdAt).catch(() => undefined);
  const tourPath = `${draft.dir}/tour.json`;
  await $.fs.write(tourPath, tour);
}

async function waitForPickup($: EngineHost, context: PickupContext): Promise<ToolOutcome> {
  const draft = context.draft;
  const positionPath = `${draft.dir}/position.json`;
  for (let i = 0; i < PICKUP_TRIES; i++) {
    const options = { signal: context.signal };
    await $.clock.sleep(PICKUP_WAIT_MS, options);
    const position = await readJson<Position>($, positionPath);
    if (position?.tourId === draft.id) {
      const message = playingMessage(draft, context.editor);
      return { result: message };
    }
  }
  const message = missedMessage($, draft, context.editor);
  return { result: message };
}

async function startTour($: EngineHost, e: unknown, signal: AbortSignal | undefined): Promise<ToolOutcome> {
  const input = e as Record<string, unknown>;
  const editor = await readEditor($);
  const cwd = await $.session.cwd();
  const parsed = toSections(input, cwd);
  if (typeof parsed === 'string') {
    return { deny: parsed };
  }
  const { sections, steps } = parsed;
  const range = str(input.range)?.trim();
  if (rangeInvalid(range)) {
    return { deny: 'range must be a git range such as main...HEAD' };
  }
  await attachDiffs($, steps, range).catch(() => undefined);
  await attachSources($, steps).catch(() => undefined);
  const recall = toRecall(input.recall);
  const activities = toActivities(input.activities, steps);
  const dir = await sessionDir($);
  const createdAt = await $.clock.now();
  const id = `tour-${createdAt}`;
  const title = str(input.title) ?? 'Code tour';
  const draft: TourDraft = { input, sections, steps, recall, activities, dir, createdAt, id, title };
  await writeTourFiles($, draft);
  const context: PickupContext = { draft, editor, signal };
  return waitForPickup($, context);
}

function pendingActivityFor(pending: Question | undefined, at: number): QuestionActivity | undefined {
  if (!pending) {
    return undefined;
  }
  const activity = pending.activity;
  if (!activity) {
    return undefined;
  }
  const askedAt = pending.askedAt ?? 0;
  if (at - askedAt < ACTIVITY_WINDOW_MS) {
    return activity;
  }
  return undefined;
}

function findVerdict(value: unknown): Verdict | undefined {
  return VERDICTS.find((candidate) => candidate === value) as Verdict | undefined;
}

function activityFromRaw(raw: Record<string, unknown> | undefined): AnswerActivity | undefined {
  if (!raw) {
    return undefined;
  }
  const id = str(raw.id);
  const verdict = findVerdict(raw.verdict);
  if (!id) {
    return undefined;
  }
  if (!verdict) {
    return undefined;
  }
  return { id, verdict };
}

function chooseActivity(
  raw: Record<string, unknown> | undefined,
  fallback: QuestionActivity | undefined,
): AnswerActivity | undefined {
  const given = activityFromRaw(raw);
  if (given) {
    return given;
  }
  if (!fallback) {
    return undefined;
  }
  return { id: fallback.id, verdict: 'retry' };
}

function answerLine(givenLine: number | undefined, position: Position | undefined): number | undefined {
  if (givenLine !== undefined) {
    return givenLine;
  }
  if (!position) {
    return undefined;
  }
  return position.line;
}

function inputActivity(value: unknown): Record<string, unknown> | undefined {
  if (isRecord(value)) {
    return value;
  }
  return undefined;
}

async function resolveAnswerFile(
  $: EngineHost,
  givenFile: string | undefined,
  position: Position | undefined,
): Promise<string | undefined> {
  if (!givenFile) {
    return position?.file;
  }
  const cwd = await $.session.cwd();
  return absolute(givenFile, cwd);
}

function answerEndLine(
  givenLine: number | undefined,
  givenEnd: number | undefined,
  position: Position | undefined,
): number | undefined {
  if (givenLine === undefined) {
    return position?.endLine;
  }
  if (givenEnd === undefined) {
    return undefined;
  }
  if (givenEnd > givenLine) {
    return givenEnd;
  }
  return undefined;
}

function answerLocation(file: string | undefined, line: number | undefined, endLine: number | undefined): string {
  if (!file) {
    return '';
  }
  const start = line ?? 1;
  const span = lineSpan(start, endLine);
  return ` at ${file}:${span}`;
}

async function handleSay($: EngineHost, input: Record<string, unknown>): Promise<ToolOutcome> {
  const text = str(input.text);
  if (!text) {
    return { deny: 'text is required' };
  }
  const dir = await sessionDir($);
  const positionPath = `${dir}/position.json`;
  const position = await readJson<Position>($, positionPath);
  const givenFile = str(input.file);
  const file = await resolveAnswerFile($, givenFile, position);
  const givenLine = lineNumber(input.line);
  const line = answerLine(givenLine, position);
  const givenEnd = lineNumber(input.endLine);
  const endLine = answerEndLine(givenLine, givenEnd, position);
  const at = await $.clock.now();
  const questionPath = `${dir}/question.json`;
  const pending = await readJson<Question>($, questionPath);
  const fallbackActivity = pendingActivityFor(pending, at);
  const rawActivity = inputActivity(input.activity);
  const activity = chooseActivity(rawActivity, fallbackActivity);
  const answer: Record<string, unknown> = {
    id: `answer-${at}`,
    text,
    file,
    line,
    endLine,
    glossary: toGlossary(input.glossary),
  };
  if (activity) {
    answer.activity = activity;
  }
  answer.at = at;
  const payload = JSON.stringify(answer);
  const answerPath = `${dir}/answer.json`;
  await $.fs.write(answerPath, payload);
  const editor = await readEditor($);
  const player = playingPlayer(editor);
  const location = answerLocation(file, line, endLine);
  return { result: `Shown in ${player}${location}.` };
}

async function learnerProfileResult($: EngineHost): Promise<ResultPayload> {
  const profile = await readProfile($).catch(() => undefined);
  const text = interestsText(profile, true);
  return { result: text };
}

async function handleSetup($: EngineHost, input: Record<string, unknown>): Promise<ToolOutcome> {
  const requested = str(input.editor);
  if (requested === undefined) {
    const savedEditor = await readEditor($);
    return { result: setupText($.provider, savedEditor) };
  }
  const editor = EDITORS.find((known) => known === requested);
  if (editor === undefined) {
    return { deny: 'editor must be "vscode", "cli" or "other"' };
  }
  const saved = await saveEditor($, editor);
  if (!saved) {
    return { deny: SAVE_EDITOR_ERROR };
  }
  return { result: setupText($.provider, editor) };
}

function tourStep(playing: TourState): Step | undefined {
  const position = playing.position;
  if (position.step === undefined) {
    return undefined;
  }
  const tour = playing.tour;
  const steps = tour.steps;
  if (!steps) {
    return undefined;
  }
  return steps[position.step - 1];
}

function stepSection(playing: TourState, step: Step | undefined): Section | undefined {
  if (step?.section === undefined) {
    return undefined;
  }
  const tour = playing.tour;
  const sections = tour.sections;
  if (!sections) {
    return undefined;
  }
  return sections[step.section];
}

function tourStepsOf(tour: PlayingTour): Step[] {
  if (!tour.steps) {
    return [];
  }
  return tour.steps;
}

function sectionTitleOf(section: Section | undefined): string | undefined {
  if (!section) {
    return undefined;
  }
  return section.title;
}

function stepValue(step: Step | undefined, name: keyof Step): unknown {
  if (!step) {
    return undefined;
  }
  return step[name];
}

function tourPositionResult(playing: TourState): string {
  const position = playing.position;
  const tour = playing.tour;
  const step = tourStep(playing);
  const section = stepSection(playing, step);
  const stepList = tourStepsOf(tour);
  const stepFiles = stepList.map((candidate) => candidate.file);
  const files = [...new Set(stepFiles)];
  const snapshot = {
    tourId: tour.id,
    tourTitle: tour.title,
    overview: tour.overview,
    files,
    step: position.step,
    total: position.total,
    file: position.file,
    line: position.line,
    endLine: position.endLine,
    code: position.code,
    section: sectionTitleOf(section),
    title: stepValue(step, 'title'),
    what: stepValue(step, 'what'),
    explain: stepValue(step, 'explain'),
    complexity: stepValue(step, 'complexity'),
    note: stepValue(step, 'note'),
  };
  return JSON.stringify(snapshot, null, 2);
}

async function tourPositionOutcome($: EngineHost): Promise<ToolOutcome> {
  const playing = await playingTour($);
  if (!playing) {
    return { result: 'No tour is running in the Braniac player.' };
  }
  const result = tourPositionResult(playing);
  return { result };
}

function shouldStartTour(state: EngineState, reason: string | undefined): boolean {
  if (reason !== 'answer') {
    return false;
  }
  return state.changedFiles.size > 0;
}

export type EngineTurn = {
  reason?: string;
  agentId?: string;
  answer?: unknown;
};

export type EngineOptions = {
  autoTour?: boolean;
};

export class BraniacEngine {
  private host: EngineHost;
  private readonly state: EngineState = createState();

  constructor(
    host: EngineHost,
    private readonly options: EngineOptions = {},
  ) {
    this.host = host;
  }

  setHost(host: EngineHost): void {
    this.host = host;
  }

  async startSession(): Promise<void> {
    const host = this.host;
    await registerTools(host);
    await offerSetup(host).catch(() => undefined);
    const questionPath = `${await sessionDir(host)}/question.json`;
    const pending = await readJson<Question>(host, questionPath);
    this.state.lastQuestionId = pending?.id;
    await host.clock.every(POLL_MS, () => {
      void pollQuestions(host, this.state).catch(() => undefined);
    });
  }

  beginTurn(): void {
    if (this.options.autoTour === false) {
      return;
    }
    this.state.turnSnapshot = snapshotWorkingTrees(this.host).catch(() => new Map());
  }

  recordEdit(file: string): void {
    if (file) {
      const files = this.state.changedFiles;
      files.add(file);
    }
  }

  isBraniacAgent(agentId: string): boolean {
    const agents = this.state.braniacAgents;
    return agents.has(agentId);
  }

  async finishAgent(agentId: string, answer: unknown): Promise<boolean> {
    const agents = this.state.braniacAgents;
    const task = agents.get(agentId);
    if (!task) {
      return false;
    }
    if (task === 'tour') {
      const line = replyLine(answer);
      if (line) {
        const ui = this.host.ui;
        await ui.toast(line, { timeoutMs: 10_000 });
      }
    }
    return true;
  }

  async completeTurn(turn: EngineTurn): Promise<void> {
    if (turn.agentId !== undefined) {
      await this.finishAgent(turn.agentId, turn.answer);
      return;
    }
    if (!this.canCompleteTurn()) {
      return;
    }
    this.state.completingTurn = true;
    try {
      await this.finishMainTurn(turn.reason);
    } finally {
      this.state.completingTurn = false;
    }
  }

  private canCompleteTurn(): boolean {
    if (this.options.autoTour === false) {
      return false;
    }
    return !this.state.completingTurn;
  }

  private async finishMainTurn(reason: string | undefined): Promise<void> {
    const state = this.state;
    const pending = state.turnSnapshot;
    state.turnSnapshot = undefined;
    if (pending) {
      await recordChangesSince(this.host, state, pending).catch(() => undefined);
    }
    if (shouldStartTour(state, reason)) {
      await startAutoTour(this.host, state).catch(() => undefined);
    }
  }

  async runTool(name: string, input: unknown, signal?: AbortSignal): Promise<ToolOutcome> {
    const raw = toolInput(input);
    const short = shortToolName(name);
    try {
      return await dispatchTool({ host: this.host, name: short, input: raw, signal });
    } catch {
      return failedOutcome();
    }
  }
}

type ToolHandler = ($: EngineHost, input: Record<string, unknown>, signal?: AbortSignal) => Promise<ToolOutcome>;

const TOOL_HANDLERS: Record<string, ToolHandler> = {
  start_tour: ($, input, signal) => startTour($, input, signal),
  say: ($, input) => handleSay($, input),
  learner_profile: ($) => learnerProfileResult($),
  tour_position: ($) => tourPositionOutcome($),
  setup: ($, input) => handleSetup($, input),
};

function toolInput(input: unknown): Record<string, unknown> {
  if (isRecord(input)) {
    return input;
  }
  return {};
}

type ToolDispatch = {
  host: EngineHost;
  name: string;
  input: Record<string, unknown>;
  signal?: AbortSignal;
};

async function dispatchTool(dispatch: ToolDispatch): Promise<ToolOutcome> {
  const handler = TOOL_HANDLERS[dispatch.name];
  if (!handler) {
    return { deny: `Unknown Braniac tool: ${dispatch.name}` };
  }
  return handler(dispatch.host, dispatch.input, dispatch.signal);
}

function shortToolName(name: string): string {
  const legacy = `mcp__${PLUGIN}__`;
  if (name.startsWith(legacy)) {
    return name.slice(legacy.length);
  }
  const prefixed = `${PLUGIN}_`;
  if (name.startsWith(prefixed)) {
    return name.slice(prefixed.length);
  }
  return name;
}

function failedOutcome(): DenyResult {
  return {
    deny: `${PLUGIN} could not reach ~/.braniac/sessions. Check that the folder is writable.`,
  };
}

export function createEngine(host: EngineHost, options: EngineOptions = {}): BraniacEngine {
  return new BraniacEngine(host, options);
}

export type { EngineHost, ProviderProfile };
