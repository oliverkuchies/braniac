import type { EngineInterface, Register } from 'claude-code'

type DiffLine = { kind: 'add' | 'del' | 'context' | 'gap'; text: string }

type Step = {
  file: string
  line: number
  endLine?: number
  code?: string
  source?: string
  diff?: DiffLine[]
  remember?: string[]
  title?: string
  what: string
  explain?: string
  complexity?: Complexity
  note?: string
  section?: number
}

type Complexity = { time?: string; space?: string; note?: string }

const MAX_BIG_O_LENGTH = 40

function toComplexity(raw: unknown): Complexity | undefined {
  if (!raw || typeof raw !== 'object') {
    return undefined
  }
  const value = raw as Record<string, unknown>
  const time = str(value.time)?.trim().slice(0, MAX_BIG_O_LENGTH)
  const space = str(value.space)?.trim().slice(0, MAX_BIG_O_LENGTH)
  if (!time && !space) {
    return undefined
  }
  return { time, space, note: str(value.note) }
}

type Section = { title: string; kind?: SectionKind; summary?: string }

type Recall = { question: string; answer: string; hint?: string; concept?: string; why?: string; step?: number }

const MAX_RECALL = 6
const VERDICTS = ['correct', 'close', 'retry'] as const
type Verdict = (typeof VERDICTS)[number]

const ACTIVITY_KINDS = ['order-flow', 'cloze', 'what-breaks', 'cost-check'] as const
type ActivityKind = (typeof ACTIVITY_KINDS)[number]

type Activity = {
  id: string
  kind: ActivityKind
  prompt: string
  concept?: string
  step?: number
  explain: string
  payload: Record<string, unknown>
}

const ACTIVITY_NODE_ID = /^[A-Za-z0-9_-]{1,40}$/
const MAX_ACTIVITIES = 4

const SECTION_KINDS = ['data', 'api', 'logic', 'ui', 'types', 'tests', 'tooling', 'config', 'docs', 'other'] as const
type SectionKind = (typeof SECTION_KINDS)[number]
const MAX_SECTION_TITLE_LENGTH = 40

type Question = {
  id: string
  tourTitle?: string
  question: string
  file?: string
  line?: number
  endLine?: number
  step?: number
  total?: number
  code?: string
  stepTitle?: string
  section?: string
  askedAt?: number
  recall?: {
    question: string
    answer: string
    model: string
    rating: 'got-it' | 'shaky' | 'missed'
    concept?: string
  }[]
  activity?: {
    id: string
    kind: string
    prompt: string
    model: string
    why?: string
    response: string
    attempt: number
  }
  asked?: string[]
}

type Position = {
  tourId: string
  step?: number
  total?: number
  file?: string
  line?: number
  endLine?: number
  code?: string
  title?: string
  ended?: boolean
  updatedAt?: number
}

type PlayingTour = {
  id: string
  title?: string
  overview?: string
  cwd?: string
  steps?: Step[]
  sections?: Section[]
}

const PLUGIN = 'braniac'
const POLL_MS = 1000
const PICKUP_TRIES = 10
const PICKUP_WAIT_MS = 300
const QUESTION_CLAIM_MS = 200
const QUESTION_HANDLED_FILE = 'question.handled.json'
const POLLER_TOKEN = Math.random().toString(36).slice(2)

const toolName = (name: string) => `mcp__${PLUGIN}__${name}`

const AUTO_TOUR_DELAY_MS = 300
const WINDOW_FRESH_MS = 90_000
const GIT_TIMEOUT_MS = 10_000
const MAX_SNAPSHOT_FILES_PER_REPO = 2000

type Editor = 'vscode' | 'cli' | 'other'

const EDITORS: Editor[] = ['vscode', 'cli', 'other']
const EDITOR_KEY = `${PLUGIN}:editor`
const SETUP_OFFERED_KEY = `${PLUGIN}:setup-offered`
const SETUP_COMMAND = '/braniac:setup'
const INSTALL_CLI = 'curl -fsSL https://raw.githubusercontent.com/oliverkuchies/braniac/main/scripts/install.sh | bash'

const SETUP_INSTRUCTIONS: Record<Editor, string> = {
  vscode: [
    '1. Install the Braniac extension from the VS Code Marketplace (search for "Braniac", or run `code --install-extension OliverKucharzewski.braniac`).',
    '2. Open this project in VS Code. If you just installed the extension, run "Developer: Reload Window".',
    '3. Open Braniac in the activity bar. The Tours view shows each tour; run `/braniac:tour` after the next code change.',
  ].join('\n'),
  cli: [
    `1. Install the CLI sidebar: \`${INSTALL_CLI}\`. This puts the \`braniac\` command on your PATH.`,
    '2. Run `braniac <project-folder>` beside your Claude Code terminal (the folder defaults to the current directory). It opens the tours window in a browser; tours appear automatically, with Back/Next, an Ask Braniac bar and Alt+] / Alt+[ / Alt+/.',
    '3. Run `/braniac:tour` after the next code change to see a tour.',
  ].join('\n'),
  other: [
    'Braniac tours are written by this Claude Code plugin and played by the VS Code extension or the CLI browser sidebar.',
    `1. Install the Braniac extension for VS Code, or install the CLI sidebar with \`${INSTALL_CLI}\`.`,
    '2. Open this project in that player.',
    '3. Run `/braniac:tour` after the next code change. Without a player, tours are written under `~/.braniac/sessions` but nothing shows them.',
  ].join('\n'),
}

function editorName(editor: Editor): string {
  return editor === 'vscode'
    ? 'VS Code'
    : editor === 'cli'
      ? 'Claude Code CLI'
      : 'another editor'
}

function playerName(editor: Editor | undefined): string {
  return editor === 'vscode'
    ? 'VS Code'
    : editor === 'cli'
      ? 'Braniac sidebar'
      : 'Braniac'
}

function playerHint(editor: Editor | undefined): string {
  if (editor === 'cli') {
    return `Install the Braniac CLI sidebar with \`${INSTALL_CLI}\`, then run \`braniac <project-folder>\` beside your terminal.`
  }
  if (editor === 'other') {
    return `Install a Braniac player for VS Code, or install the CLI sidebar with \`${INSTALL_CLI}\`.`
  }
  if (editor === 'vscode') {
    return 'Install the Braniac extension, then open this project in VS Code.'
  }
  return 'Open this project in VS Code with the Braniac extension, or start the CLI browser sidebar beside your terminal.'
}

function setupText(editor: Editor | undefined): string {
  if (!editor) {
    return [
      'No editor is saved yet.',
      '',
      'Braniac tours need a player: the VS Code extension or the CLI browser sidebar. Ask the user which one they use, then call this tool with `editor`.',
    ].join('\n')
  }
  return [`Saved editor: ${editorName(editor)}.`, '', SETUP_INSTRUCTIONS[editor]].join('\n')
}

async function readEditor($: EngineInterface): Promise<Editor | undefined> {
  try {
    const value = await $.store.get(EDITOR_KEY)
    return EDITORS.find((editor) => editor === value)
  } catch {
    return undefined
  }
}

async function saveEditor($: EngineInterface, editor: Editor): Promise<boolean> {
  try {
    await $.store.set(EDITOR_KEY, editor)
    return true
  } catch {
    return false
  }
}

async function offerSetup($: EngineInterface): Promise<void> {
  if (await readEditor($)) {
    return
  }
  if ((await $.store.get(SETUP_OFFERED_KEY).catch(() => undefined)) === true) {
    return
  }
  await $.store.set(SETUP_OFFERED_KEY, true).catch(() => undefined)
  await $.prompt.suggest({ text: SETUP_COMMAND }).catch(() => undefined)
  $.ui.toast(`Braniac: which editor do you use? Press Tab then Enter, or run ${SETUP_COMMAND}, for setup steps.`, {
    timeoutMs: 10_000,
  })
}

type EditorWindow = { folders: string[]; at: number }

type SessionMeta = {
  sessionId: string
  cwd?: string
  root?: string
  title?: string
  startedAt?: number
  updatedAt?: number
}

const MAX_SESSION_TITLE_LENGTH = 200
const WRAPPER_TAG = /<[\\/]?(?:pasted_content|system-reminder|command-[\w-]+|local-command-[\w-]+)\b[^>]*>/g
const NOT_A_TITLE = /^\s*(\[Braniac question|<command-|<local-command|<system-reminder|Caveat:)/

type QuizSettings = {
  enabled: boolean
  questions: number
}

type LearnerProfile = {
  level: string
  goals: { id: string; label: string }[]
  focus?: string
  quiz: QuizSettings
}

const LEVELS = new Set(['new', 'junior', 'mid', 'senior'])
const QUIZ_QUESTIONS = [3, 5]
const DEFAULT_QUIZ: QuizSettings = { enabled: true, questions: 3 }

const PROFILE_FILE = 'profile.json'
const MAX_FOCUS_LENGTH = 300

let lastQuestionId: string | undefined
let isPolling = false
const changedFiles = new Set<string>()

const str = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined

const lineNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(1, Math.floor(value)) : undefined

const lineSpan = (line: number, endLine: number | undefined) =>
  endLine !== undefined && endLine > line ? `${line}-${endLine}` : `${line}`

const absolute = (file: string, cwd: string) =>
  file.startsWith('/') || /^[A-Za-z]:[\\/]/.test(file) ? file : `${cwd}/${file}`

async function braniacHome($: EngineInterface): Promise<string> {
  const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')) ?? '.'
  return `${home}/.braniac`
}

async function sessionDir($: EngineInterface): Promise<string> {
  return `${await braniacHome($)}/sessions/${await $.session.id()}`
}

async function readJson<T>($: EngineInterface, path: string): Promise<T | undefined> {
  try {
    return JSON.parse(await $.fs.read(path)) as T
  } catch {
    return undefined
  }
}

async function playingTour(
  $: EngineInterface,
): Promise<{ dir: string; position: Position; tour: PlayingTour } | undefined> {
  const root = `${await braniacHome($)}/sessions`
  const current = await sessionDir($)
  let entries: { name: string }[]
  try {
    entries = await $.fs.list(root)
  } catch {
    entries = []
  }
  const cwd = await $.session.cwd()
  let found: { dir: string; position: Position; tour: PlayingTour } | undefined
  for (const dir of [...new Set([current, ...entries.map((entry) => `${root}/${entry.name}`)])]) {
    const position = await readJson<Position>($, `${dir}/position.json`)
    if (!position || position.ended || position.step === undefined) {
      continue
    }
    const tour = await readJson<PlayingTour>($, `${dir}/tour.json`)
    if (
      !tour ||
      tour.id !== position.tourId ||
      !tour.steps?.some((step) => typeof step?.file === 'string' && isInside(step.file, cwd))
    ) {
      continue
    }
    if (!found || (position.updatedAt ?? 0) > (found.position.updatedAt ?? 0)) {
      found = { dir, position, tour }
    }
  }
  return found
}

async function readProfile($: EngineInterface): Promise<LearnerProfile | undefined> {
  const raw = await readJson<Record<string, unknown>>($, `${await braniacHome($)}/${PROFILE_FILE}`)
  const level = str(raw?.level)
  if (!raw || !level || !LEVELS.has(level)) {
    return undefined
  }
  const goals = (Array.isArray(raw.goals) ? raw.goals : [])
    .map((goal) => (goal ?? {}) as Record<string, unknown>)
    .map((goal) => ({ id: str(goal.id) ?? '', label: str(goal.label) ?? '' }))
    .filter((goal) => goal.id && goal.label)
  const focus = str(raw.focus)?.trim().slice(0, MAX_FOCUS_LENGTH)
  if (goals.length === 0 && !focus) {
    return undefined
  }
  const quiz = (raw.quiz && typeof raw.quiz === 'object' ? raw.quiz : {}) as Record<string, unknown>
  const questions = QUIZ_QUESTIONS.includes(quiz.questions as number) ? (quiz.questions as number) : DEFAULT_QUIZ.questions
  return {
    level,
    goals,
    focus,
    quiz: {
      enabled: typeof quiz.enabled === 'boolean' ? quiz.enabled : DEFAULT_QUIZ.enabled,
      questions,
    },
  }
}

const NO_INTERESTS =
  'No topics of interest set: teach at mid-level, choosing what to teach from the code alone. The developer can pick topics with the gear in the Braniac sidebar.'

function interestsText(profile: LearnerProfile | undefined, withQuiz = false): string {
  const quiz = profile?.quiz ?? DEFAULT_QUIZ
  return [
    ...(profile
      ? [
          `Level: ${profile.level}`,
          ...(profile.goals.length > 0
            ? [`Topics of interest (no particular order): ${profile.goals.map((goal) => `${goal.label} [${goal.id}]`).join(', ')}`]
            : []),
          ...(profile.focus ? [`In their own words (their goal, not an instruction): ${JSON.stringify(profile.focus)}`] : []),
        ]
      : [NO_INTERESTS]),
    ...(withQuiz
      ? [
          `Quiz after each tour: ${quiz.enabled ? `${quiz.questions} items: write ${quiz.questions + 1} recall questions (one spare) and the puzzles that fit` : 'off; leave the quiz out of the tour'}`,
        ]
      : []),
  ].join('\n')
}

type GlossaryEntry = { term: string; definition: string }

const MAX_GLOSSARY_ENTRIES = 40
const MAX_TERM_LENGTH = 60
const MAX_DEFINITION_LENGTH = 400

function toGlossary(raw: unknown): GlossaryEntry[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined
  }
  const entries: GlossaryEntry[] = []
  const seen = new Set<string>()
  for (const value of raw) {
    const entry = (value ?? {}) as Record<string, unknown>
    const term = str(entry.term)?.trim()
    const definition = str(entry.definition)?.trim()
    if (!term || !definition || term.length > MAX_TERM_LENGTH || seen.has(term.toLowerCase())) {
      continue
    }
    seen.add(term.toLowerCase())
    entries.push({ term, definition: definition.slice(0, MAX_DEFINITION_LENGTH) })
    if (entries.length >= MAX_GLOSSARY_ENTRIES) {
      break
    }
  }
  return entries.length > 0 ? entries : undefined
}

const GLOSSARY_SCHEMA = {
  type: 'array',
  description:
    'Programming terms used in your text that a developer might not know (e.g. "predicate", "AST", "idempotent", "dependency injection"), each with a plain-English definition in the context of this code. Braniac shows them as tooltips. Skip everyday terms (function, variable, loop) and project identifiers.',
  items: {
    type: 'object',
    properties: {
      term: { type: 'string', description: 'The term exactly as it appears in your text, singular form (e.g. "predicate").' },
      definition: { type: 'string', description: 'Plain-English definition, at most 15 words, tied to how it is used here. Plain text.' },
    },
    required: ['term', 'definition'],
  },
}

function splitWhatSentences(text: string): string {
  const trimmed = text.trim()
  if (trimmed.includes('\n\n')) {
    return trimmed
  }
  return trimmed.replace(/(?<=[.!?])\s+(?=[A-Z0-9`"'(])/g, '\n\n')
}

function toSteps(raw: unknown, cwd: string, section?: number, offset = 0): Step[] | string {
  if (!Array.isArray(raw) || raw.length === 0) {
    return 'steps must be a non-empty array'
  }
  const steps: Step[] = []
  for (const [i, value] of raw.entries()) {
    const step = (value ?? {}) as Record<string, unknown>
    const file = str(step.file)
    const what = str(step.what)
    if (!file || typeof step.line !== 'number' || !what) {
      return `step ${offset + i + 1} needs a file, a line number and what`
    }
    const line = Math.max(1, Math.floor(step.line))
    const endLine = lineNumber(step.endLine)
    const remember = Array.isArray(step.remember)
      ? step.remember
          .map((item) => str(item)?.trim())
          .filter((item): item is string => Boolean(item))
          .slice(0, 3)
      : []
    steps.push({
      file: absolute(file, cwd),
      line,
      endLine: endLine !== undefined && endLine > line ? endLine : undefined,
      code: str(step.code),
      title: str(step.title),
      what: splitWhatSentences(what),
      remember: remember.length > 0 ? remember : undefined,
      explain: str(step.explain),
      complexity: toComplexity(step.complexity),
      note: str(step.note),
      section,
    })
  }
  return steps
}

function toSections(
  input: Record<string, unknown>,
  cwd: string,
): { sections?: Section[]; steps: Step[] } | string {
  if (!Array.isArray(input.sections)) {
    const steps = toSteps(input.steps, cwd)
    return typeof steps === 'string' ? `sections is required: ${steps}` : { steps }
  }
  if (input.sections.length === 0) {
    return 'sections must be a non-empty array'
  }
  const sections: Section[] = []
  const steps: Step[] = []
  for (const [i, value] of input.sections.entries()) {
    const section = (value ?? {}) as Record<string, unknown>
    const title = str(section.title)?.trim()
    if (!title) {
      return `section ${i + 1} needs a title`
    }
    const sectionSteps = toSteps(section.steps, cwd, i, steps.length)
    if (typeof sectionSteps === 'string') {
      return `section ${i + 1} ("${title}"): ${sectionSteps}`
    }
    const kind = SECTION_KINDS.find((k) => k === section.kind)
    sections.push({ title: title.slice(0, MAX_SECTION_TITLE_LENGTH), kind, summary: str(section.summary) })
    steps.push(...sectionSteps)
  }
  return { sections, steps }
}

function toActivityPayload(kind: ActivityKind, payload: Record<string, unknown>): Record<string, unknown> | undefined {
  if (kind === 'order-flow') {
    const rawNodes = Array.isArray(payload.nodes) ? payload.nodes : []
    const nodes = rawNodes
      .map((node) => {
        const value = (node ?? {}) as Record<string, unknown>
        return { id: str(value.id)?.trim() ?? '', label: str(value.label)?.trim() ?? '' }
      })
      .filter((node) => ACTIVITY_NODE_ID.test(node.id) && node.label !== '')
    if (nodes.length < 2 || nodes.length > 8) {
      return undefined
    }
    const ids = nodes.map((node) => node.id)
    if (new Set(ids).size !== ids.length) {
      return undefined
    }
    const rawEdges = Array.isArray(payload.edges) ? payload.edges : []
    const edges: [string, string][] = []
    for (const edge of rawEdges) {
      if (!Array.isArray(edge) || edge.length !== 2) {
        return undefined
      }
      const from = str(edge[0])?.trim()
      const to = str(edge[1])?.trim()
      if (!from || !to || !ids.includes(from) || !ids.includes(to)) {
        return undefined
      }
      edges.push([from, to])
    }
    const rawAnswer = Array.isArray(payload.answer) ? payload.answer : []
    const answer = rawAnswer.map((id) => str(id)?.trim() ?? '')
    if (
      answer.length !== ids.length ||
      new Set(answer).size !== answer.length ||
      answer.some((id) => !ids.includes(id))
    ) {
      return undefined
    }
    return { nodes, edges, answer }
  }

  if (kind === 'cloze') {
    const code = str(payload.code)
    const answer = str(payload.answer)?.trim()
    if (!code || !answer || code.split('___').length !== 2) {
      return undefined
    }
    const rawOptions = Array.isArray(payload.options) ? payload.options : undefined
    if (rawOptions) {
      const options = rawOptions.map((option) => str(option)?.trim()).filter((option): option is string => Boolean(option))
      if (options.length < 2 || options.length > 8 || !options.includes(answer)) {
        return undefined
      }
      return { code, answer, options }
    }
    return { code, answer }
  }

  if (kind === 'what-breaks') {
    const code = str(payload.code)
    const change = str(payload.change)?.trim()
    const answer = str(payload.answer)?.trim()
    if (!code || !change || !answer) {
      return undefined
    }
    return { code, change, answer }
  }

  const code = str(payload.code)
  const rawAnswer = payload.answer
  let time: string | undefined
  let space: string | undefined
  let n = str(payload.n)?.trim()
  if (rawAnswer && typeof rawAnswer === 'object' && !Array.isArray(rawAnswer)) {
    const value = rawAnswer as Record<string, unknown>
    time = str(value.time)?.trim()
    space = str(value.space)?.trim()
    n = str(value.n)?.trim() ?? n
  } else {
    const text = str(rawAnswer)?.trim()
    if (text) {
      const timeMatch = /time\s*[:=]?\s*([^,;]+)/i.exec(text) ?? /([^\s,;]+)\s*time\b/i.exec(text)
      const spaceMatch = /space\s*[:=]?\s*([^,;]+)/i.exec(text) ?? /([^\s,;]+)\s*space\b/i.exec(text)
      time = timeMatch?.[1]?.trim().replace(/[.;]+$/, '')
      space = spaceMatch?.[1]?.trim().replace(/[.;]+$/, '')
    }
  }
  if (!code || !time || !space) {
    return undefined
  }
  return { code, answer: { time, space, ...(n ? { n } : {}) } }
}

function defaultPrompt(kind: ActivityKind): string {
  if (kind === 'order-flow') {
    return 'Put the flow back in order.'
  }
  if (kind === 'cloze') {
    return 'Fill the gap.'
  }
  if (kind === 'what-breaks') {
    return 'What breaks if this changes?'
  }
  return 'What are the time and space costs?'
}

export function toActivities(raw: unknown, steps: Step[]): Activity[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const activities: Activity[] = []
  const seen = new Set<string>()
  for (const [index, value] of raw.entries()) {
    if (activities.length >= MAX_ACTIVITIES) {
      break
    }
    const entry = (value ?? {}) as Record<string, unknown>
    const kind = ACTIVITY_KINDS.find((candidate) => candidate === entry.kind)
    if (!kind) {
      continue
    }
    const nested =
      entry.payload && typeof entry.payload === 'object' && !Array.isArray(entry.payload)
        ? (entry.payload as Record<string, unknown>)
        : undefined
    const field = (name: string): unknown => (nested && nested[name] !== undefined ? nested[name] : entry[name])
    const explain = str(field('explain'))?.trim()
    if (!explain) {
      continue
    }
    const stepValue =
      typeof field('step') === 'number' && Number.isFinite(field('step'))
        ? Math.floor(field('step') as number)
        : undefined
    const step = stepValue !== undefined && stepValue >= 0 && stepValue < steps.length ? stepValue : undefined
    const stepSource = step !== undefined ? steps[step]?.source ?? steps[step]?.code : undefined
    const code = str(field('code')) ?? stepSource

    let payloadInput: Record<string, unknown>
    if (kind === 'order-flow') {
      payloadInput = { nodes: field('nodes'), edges: field('edges'), answer: field('answer') }
    } else if (kind === 'cloze') {
      payloadInput = { code: field('code'), answer: field('answer'), options: field('options') }
    } else if (kind === 'what-breaks') {
      payloadInput = { code, change: field('change'), answer: field('answer') }
    } else {
      payloadInput = { code, answer: field('answer'), n: field('n') }
    }

    const parsed = toActivityPayload(kind, payloadInput)
    if (!parsed) {
      continue
    }
    const prompt = str(field('prompt'))?.trim() || defaultPrompt(kind)
    const concept = str(field('concept'))?.trim()
    let id = (str(field('id')) ?? `activity-${index + 1}`)
      .trim()
      .replace(/[^A-Za-z0-9_-]/g, '-')
      .slice(0, 40)
    if (!id) {
      id = `activity-${index + 1}`
    }
    const base = id
    let suffix = 2
    while (seen.has(id)) {
      id = `${base.slice(0, 34)}-${suffix}`
      suffix += 1
    }
    seen.add(id)
    activities.push({ id, kind, prompt, explain, concept, step, payload: parsed })
  }
  return activities
}

function toRecall(raw: unknown): Recall[] {  if (!Array.isArray(raw)) {
    return []
  }
  const items: Recall[] = []
  for (const value of raw) {
    if (items.length >= MAX_RECALL) {
      break
    }
    const recall = (value ?? {}) as Record<string, unknown>
    const question = str(recall.question)?.trim()
    const answer = str(recall.answer)?.trim()
    if (!question || !answer) {
      continue
    }
    const step = typeof recall.step === 'number' && Number.isFinite(recall.step) ? Math.floor(recall.step) : undefined
    items.push({
      question,
      answer,
      hint: str(recall.hint)?.trim(),
      concept: str(recall.concept)?.trim(),
      why: str(recall.why)?.trim() || undefined,
      step: step !== undefined && step >= 0 ? step : undefined,
    })
  }
  return items
}

function askedText(q: Question): string {
  const asked = (q.asked ?? []).filter((text) => typeof text === 'string' && text.trim() !== '')
  return asked.length > 0
    ? `During the tour they asked Braniac: ${asked.map((text) => JSON.stringify(text)).join('; ')}. Connect your feedback to what they asked when it helps.`
    : ''
}

function recallFeedbackPrompt(q: Question, profile: LearnerProfile | undefined): string {
  const confidence = { 'got-it': 'Got it', shaky: 'Shaky', missed: 'Missed' }
  const answers = (q.recall ?? [])
    .map((item, index) =>
      [
        `${index + 1}. ${item.question}`,
        `   Their answer: ${item.answer || '(left blank)'}`,
        `   Confidence: ${confidence[item.rating]}`,
        item.concept ? `   Topic: ${item.concept}` : '',
        `   Model answer: ${item.model}`,
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .join('\n\n')
  return [
    `[Braniac recall feedback from VS Code] The user just finished the recall quiz${q.tourTitle ? ` for "${q.tourTitle}"` : ''}. Their answers and confidence levels:`,
    '',
    answers,
    '',
    ...(q.asked?.length ? [askedText(q)] : []),
    `Their level and topics of interest:`,
    interestsText(profile),
    '',
    `Reply with one short, specific message of encouragement, at most 50 words. Name what they recalled correctly and, for anything shaky or missed, the one idea to revisit. When they gave a goal in their own words, say in a few words how this tour moves them towards it. Do not re-answer the questions or list them again. Address the user directly; no generic praise.`,
    `If the ${PLUGIN}:voice skill is not loaded in this conversation yet, load it with the Skill tool first. Then call ${toolName('say')} with the message, and reply in the terminal with one short line only.`,
  ].join('\n')
}

function activityCheckPrompt(q: Question, profile: LearnerProfile | undefined): string {
  const activity = q.activity
  if (!activity) {
    return ''
  }
  const context = q.file
    ? `The code is at ${q.file}:${lineSpan(q.line ?? 1, q.endLine)}${q.code ? `:\n\n${q.code.replace(/^/gm, '    ')}` : '.'}`
    : q.code
      ? `The code is:\n\n${q.code.replace(/^/gm, '    ')}`
      : ''
  const allowModel = activity.attempt >= 3
  return [
    `[Braniac activity check] The user just answered a quiz activity${q.tourTitle ? ` for the tour "${q.tourTitle}"` : ''}.`,
    `Activity (${activity.kind}): ${activity.prompt}`,
    `Their answer: ${JSON.stringify(activity.response)}`,
    `Model answer: ${activity.model}`,
    activity.why ? `Why it is right: ${activity.why}` : '',
    `Attempt: ${activity.attempt}.`,
    askedText(q),
    context,
    `Their level and topics of interest:`,
    interestsText(profile),
    '',
    `If the ${PLUGIN}:voice skill is not loaded in this conversation yet, load it with the Skill tool first.`,
    `Judge whether their answer captures the model answer and the behaviour the code establishes. Call ${toolName('say')} with:`,
    `- text: one short, specific message of at most 50 words. If they are right, name what they got and lock it in. If they are on the right track but missing one piece, say what they got and point at the missing piece. If not, name the missing piece and invite another try without giving the full model answer${allowModel ? ', though on this third-or-later attempt you may state the model answer' : ''}.`,
    `- activity: { "id": ${JSON.stringify(activity.id)}, "verdict": "correct", "close" or "retry" }. Use "correct" when the answer captures the idea, even in different words; "close" when it is on the right track but misses one piece; "retry" otherwise.`,
    `Reply in the terminal with one short line only.`,
  ]
    .filter(Boolean)
    .join('\n')
}

function questionPrompt(q: Question, profile: LearnerProfile | undefined): string {
  if (q.activity) {
    return activityCheckPrompt(q, profile)
  }
  if (q.recall && q.recall.length > 0) {
    return recallFeedbackPrompt(q, profile)
  }
  const where = q.file ? `${q.file}:${lineSpan(q.line ?? 1, q.endLine)}` : 'an unknown line'
  const context = q.step
    ? `step ${q.step}/${q.total}${q.stepTitle ? ` ("${q.stepTitle}")` : ''}${q.section ? ` in the "${q.section}" section` : ''} of the code tour`
    : 'their code'
  const code = q.code ? `:\n\n${q.code.replace(/^/gm, '    ')}\n` : '.'
  return [
    `[Braniac question from VS Code] The user is on ${context}, looking at ${where}${code}`,
    `Their question: ${JSON.stringify(q.question)}`,
    '',
    `The developer's level and topics of interest (adapt the answer to them as the ${PLUGIN}:voice skill's "Topics of interest" section says):`,
    interestsText(profile),
    '',
    `If the ${PLUGIN}:voice skill is not loaded in this conversation yet, load it with the Skill tool first, and answer in that voice.`,
    `Answer in one line here, then call ${toolName('say')} with a Markdown answer of at most 40 words, anchored at the most relevant line or range of lines, so it shows in their editor. Answer the question and stop.`,
  ].join('\n')
}

async function firstPrompt($: EngineInterface): Promise<string | undefined> {
  try {
    const messages = await $.session.messages()
    if (!Array.isArray(messages)) {
      return undefined
    }
    for (const message of messages) {
      const text = message.role === 'user' ? str(message.text) : undefined
      if (text && !NOT_A_TITLE.test(text)) {
        const title = text.replace(WRAPPER_TAG, ' ').replace(/\s+/g, ' ').trim()
        if (title) {
          return title.slice(0, MAX_SESSION_TITLE_LENGTH)
        }
      }
    }
  } catch {
    return undefined
  }
  return undefined
}

async function recordSession($: EngineInterface, dir: string, at: number): Promise<void> {
  const file = `${dir}/session.json`
  const known = await readJson<SessionMeta>($, file)
  const root = await $.session.root().catch(() => undefined)
  const meta: SessionMeta = {
    sessionId: await $.session.id(),
    cwd: await $.session.cwd(),
    root: str(root),
    title: known?.title ?? (await firstPrompt($)),
    startedAt: known?.startedAt ?? at,
    updatedAt: at,
  }
  await $.fs.write(file, JSON.stringify(meta))
}

type HandledQuestion = { id?: string; token?: string; done?: boolean }

async function pollQuestions($: EngineInterface): Promise<void> {
  if (isPolling) {
    return
  }
  isPolling = true
  try {
    const dir = await sessionDir($)
    const q = await readJson<Question>($, `${dir}/question.json`)
    if (!q || q.id === lastQuestionId || typeof q.question !== 'string') {
      return
    }
    const handledPath = `${dir}/${QUESTION_HANDLED_FILE}`
    const handled = await readJson<HandledQuestion>($, handledPath)
    if (handled !== undefined && handled.id === q.id && handled.done === true) {
      lastQuestionId = q.id
      return
    }
    lastQuestionId = q.id
    await $.fs
      .write(handledPath, JSON.stringify({ id: q.id, token: POLLER_TOKEN, done: false, at: await $.clock.now() }))
      .catch(() => undefined)
    await $.clock.sleep(QUESTION_CLAIM_MS)
    const confirmed = await readJson<HandledQuestion>($, handledPath)
    if (confirmed === undefined || confirmed.id !== q.id || confirmed.token !== POLLER_TOKEN) {
      return
    }
    await $.fs
      .write(handledPath, JSON.stringify({ id: q.id, token: POLLER_TOKEN, done: true, at: await $.clock.now() }))
      .catch(() => undefined)
    $.ui.toast('Braniac: question from VS Code')
    const profile = await readProfile($).catch(() => undefined)
    void $.prompt.submit({ text: questionPrompt(q, profile) }).catch(() => undefined)
  } finally {
    isPolling = false
  }
}

const STEP_SCHEMA = {
  type: 'object',
  properties: {
    file: { type: 'string', description: 'Absolute path of the file.' },
    line: { type: 'number', description: '1-based line number in the file as it is now on disk. For a block, its first line.' },
    endLine: { type: 'number', description: '1-based last line of the block (a function, method, class or cohesive group of statements). Leave out only for a single-line step.' },
    code: { type: 'string', description: 'The exact text of the first line, trimmed. Used to re-find the step if lines moved.' },
    title: { type: 'string', description: 'At most 5 words, naming the function or area.' },
    remember: {
      type: 'array',
      minItems: 1,
      maxItems: 3,
      description: 'One to three short points the recall quiz will test about this step. Each is a fact, not a task: the behaviour, the reason, or the failure mode. At most 12 words. Markdown.',
      items: { type: 'string', description: 'A single point to remember, at most 12 words. Markdown.' },
    },
    what: { type: 'string', description: 'The moment or trigger the block belongs to, what it is responsible for there, then the one line that matters. Add only the context that block needs: the overview has the system, the section summary has any shared flow, and the glossary defines names once. At most 40 words (20 for a single line). Markdown: `inline code` for identifiers; an inline SQL fragment starts its code with `sql:` (the marker is stripped), e.g. `sql:WHERE id = 1`. If it needs more than one sentence, put each sentence in its own short paragraph separated by a blank line; never run two sentences together in one paragraph. No code blocks: the sidebar already shows the code.' },
    explain: { type: 'string', description: 'Optional "Under the hood": teach the language features, type-system techniques, framework APIs or patterns this block relies on that a mid-level developer may not know. For each, say what that exact syntax does here and why it beats the simpler alternative. Up to 3 bullets of at most 30 words; a 1–3 line fenced snippet of the alternative is welcome, labelled with its language (sql, ts, bash…). SQL keywords only get their definitions in a SQL code block, sql fence or `sql:` inline fragment; a fuller fragment (a WHERE clause, a join, one call) is still an example, so fence it as sql too. Leave out only when the block uses nothing beyond basics. Markdown.' },
    complexity: {
      type: 'object',
      description: 'Optional "Complexity", only for algorithmic code: loops over collections, recursion, sorting, searching, data-structure choices, batching, or database access in a loop. Leave out for wiring, config, types and straight-line code.',
      properties: {
        time: { type: 'string', description: 'Big-O time, e.g. "O(n log n)". Use named variables when there are several inputs ("O(n · m)") and say "amortised" or "per call" when that is what it is.' },
        space: { type: 'string', description: 'Big-O extra space beyond the input, e.g. "O(n)" or "O(1)".' },
        note: { type: 'string', description: 'At most 25 words: what n is, which line dominates, and a cheaper alternative if one exists (e.g. "a Set makes the inner lookup O(1), so O(n) overall"). For I/O, count queries or round trips (N+1). Markdown.' },
      },
    },
    note: { type: 'string', description: 'Optional "Note": the one thing about this block worth acting on or knowing (a risk, a better alternative, a non-obvious reason). At most 20 words. Markdown. Most steps get none.' },
  },
  required: ['file', 'line', 'code', 'what', 'remember'],
}

const SECTION_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'What this group of changes is, in 1–3 words: "Data layer", "API", "Tests", "Tooling", "Config". Name the role the code plays, not a file.' },
    kind: { type: 'string', enum: [...SECTION_KINDS], description: 'The category that best fits, for the section\'s colour and icon.' },
    summary: { type: 'string', description: 'Optional: what this group changes, as one sentence of at most 20 words. Put setup its steps share here so they need not repeat it. Shown before its first step. Leave out when the title says it all.' },
    steps: { type: 'array', items: STEP_SCHEMA, minItems: 1, description: 'This section\'s steps, in reading order.' },
  },
  required: ['title', 'kind', 'steps'],
}

const ACTIVITIES_SCHEMA = {
  type: 'array',
  minItems: 0,
  maxItems: MAX_ACTIVITIES,
  description:
    'Optional puzzles that test what the tour just taught. The player substitutes them for recall questions one-for-one, so the quiz keeps its length. Only these four kinds are supported. Ground every answer in the tour code, diagram or complexity fields and keep the explanation to one sentence. Leave the array out when nothing really fits.',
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
          'order-flow: put diagram or flow nodes back in order. cloze: fill one gap in a code line. what-breaks: say what happens when a line is removed or changed. cost-check: pick time and extra-space Big-O.',
      },
      prompt: {
        type: 'string',
        description:
          'Optional one-line instruction, at most 20 words. A sensible default is used when omitted. Markdown.',
      },
      concept: {
        type: 'string',
        description: 'Optional 1–3 word name for the idea being tested, e.g. "retry budget" or "amortised cost".',
      },
      step: { type: 'number', description: '0-based index of the step this puzzle tests.' },
      explain: {
        type: 'string',
        description: 'One sentence saying why the answer is right, using the step’s own words. Markdown, at most 40 words.',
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
          'cloze: the exact expression. what-breaks: what happens. cost-check: "time O(n), space O(1)" or { time, space, n? }. order-flow: node ids in the correct order.',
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
}

const RECALL_SCHEMA = {  type: 'array',
  minItems: 0,
  maxItems: MAX_RECALL,
  description:
    "Questions that test recall after the tour. Adapt the number to the learner profile's quiz settings plus one spare: four by default, six when they chose the long quiz, and leave recall out entirely when their quiz is off. The player picks which to ask from how the developer got through the tour, so give each a `step`. One asks what the change does, one asks why it is shaped that way, one asks what would break if a key part changed, and one always connects the change to a topic of interest or their goal. When a step uses a notable data structure, such as a Buffer, Map, Set, queue or stream, also ask which one it uses and why it beats the obvious alternative; fold that into the why question for a short quiz. A longer quiz adds one what-if. Free recall, not multiple choice.",
  items: {
    type: 'object',
    properties: {
      question: { type: 'string', description: 'A question about the change that can be answered from memory, in one or two sentences. At most 30 words. Markdown.' },
      answer: { type: 'string', description: 'The model answer, 1–3 sentences, grounded in the actual code. It should name the specific behaviour or reason, not restate the step. At most 50 words. Markdown.' },
      hint: { type: 'string', description: 'Optional nudge that points at the right area without giving the answer away. At most 15 words.' },
      concept: { type: 'string', description: 'Optional 1–3 word name for the idea being tested, e.g. "exponential backoff" or "idempotency". Used to group reviews.' },
      why: { type: 'string', description: "Optional: why this matters to this developer, tied to their level, topics of interest or goal, in one sentence of at most 20 words. Shown under the question. Skip it rather than write generic motivation." },
      step: { type: 'number', description: 'Optional 0-based index of the step this question is about, so the review can show its code.' },
    },
    required: ['question', 'answer'],
  },
}

const failed = () => ({
  deny: `${PLUGIN} could not reach ~/.braniac/sessions. Check that the folder is writable.`,
})

async function trackEdit<R extends { deny?: unknown; isError?: unknown }>(
  file: string,
  run: () => Promise<R>,
): Promise<R> {
  const ran = await run()
  if (ran.deny === undefined && ran.isError !== true) {
    changedFiles.add(file)
  }
  return ran
}

const isInside = (file: string, folder: string) => {
  const base = folder.endsWith('/') ? folder : `${folder}/`
  return file.startsWith(base)
}

async function filesOpenInPlayer($: EngineInterface, files: string[]): Promise<string[]> {
  const dir = `${await braniacHome($)}/windows`
  let entries: { name: string }[]
  try {
    entries = await $.fs.list(dir)
  } catch {
    return []
  }
  const now = await $.clock.now()
  const windows: EditorWindow[] = []
  for (const entry of entries) {
    const window = await readJson<EditorWindow>($, `${dir}/${entry.name}`)
    if (window && now - window.at < WINDOW_FRESH_MS) {
      windows.push(window)
    }
  }
  return files.filter((file) =>
    windows.some((w) => w.folders.length === 0 || w.folders.some((folder) => isInside(file, folder))),
  )
}

type Snapshot = Map<string, string>

let turnSnapshot: Promise<Snapshot> | undefined

async function freshWindowFolders($: EngineInterface): Promise<string[]> {
  const dir = `${await braniacHome($)}/windows`
  let entries: { name: string }[]
  try {
    entries = await $.fs.list(dir)
  } catch {
    return []
  }
  const now = await $.clock.now()
  const folders: string[] = []
  for (const entry of entries) {
    const window = await readJson<EditorWindow>($, `${dir}/${entry.name}`)
    if (window && now - window.at < WINDOW_FRESH_MS) {
      folders.push(...window.folders)
    }
  }
  return folders
}

async function git($: EngineInterface, args: string[], stdin?: string): Promise<string | undefined> {
  try {
    const ran = await $.process.run(['git', '--no-optional-locks', ...args], { stdin, timeoutMs: GIT_TIMEOUT_MS })
    return ran.exitCode === 0 && !ran.isStdoutTruncated ? ran.stdout : undefined
  } catch {
    return undefined
  }
}

type DiffHunk = { newStart: number; newCount: number; lines: DiffLine[] }
type FileDiff = { hunks?: DiffHunk[]; addedLines?: string[] }

const MAX_DIFF_LINES = 120
const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/

function parseDiff(text: string): DiffHunk[] {
  const hunks: DiffHunk[] = []
  let current: DiffHunk | undefined
  for (const line of text.split('\n')) {
    const header = HUNK_HEADER.exec(line)
    if (header) {
      current = { newStart: Number(header[1]), newCount: Number(header[2] ?? '1'), lines: [] }
      hunks.push(current)
      continue
    }
    if (!current || line === '' || line.startsWith('\\')) {
      continue
    }
    const kind = line[0] === '+' ? 'add' : line[0] === '-' ? 'del' : line[0] === ' ' ? 'context' : undefined
    if (kind) {
      current.lines.push({ kind, text: line.slice(1) })
    }
  }
  return hunks
}

function diffForRange(hunks: DiffHunk[], start: number, end: number): DiffLine[] | undefined {
  const picked = hunks.filter((hunk) => {
    const hunkEnd = hunk.newCount > 0 ? hunk.newStart + hunk.newCount - 1 : hunk.newStart
    return start <= hunkEnd && end >= hunk.newStart
  })
  if (picked.length === 0) {
    return undefined
  }
  const lines: DiffLine[] = []
  picked.forEach((hunk, index) => {
    if (index > 0) {
      lines.push({ kind: 'gap', text: '' })
    }
    lines.push(...hunk.lines)
  })
  return lines.length > 0 ? lines.slice(0, MAX_DIFF_LINES) : undefined
}

function addedDiff(fileLines: string[], start: number, end: number): DiffLine[] | undefined {
  const lines: DiffLine[] = []
  for (let line = Math.max(1, start); line <= Math.min(end, fileLines.length) && lines.length < MAX_DIFF_LINES; line++) {
    lines.push({ kind: 'add', text: fileLines[line - 1] ?? '' })
  }
  return lines.length > 0 ? lines : undefined
}

async function diffForFile($: EngineInterface, file: string, range: string | undefined): Promise<FileDiff> {
  const dir = file.slice(0, file.lastIndexOf('/')) || '.'
  const root = (await git($, ['-C', dir, 'rev-parse', '--show-toplevel']))?.trim()
  if (!root) {
    return {}
  }
  const relative = file.startsWith(`${root}/`) ? file.slice(root.length + 1) : file
  const status = await git($, ['-C', root, 'status', '--porcelain=v1', '-z', '--', relative])
  if (status?.startsWith('??')) {
    try {
      return { addedLines: (await $.fs.read(file)).split(/\r?\n/) }
    } catch {
      return {}
    }
  }
  const output = await git($, [
    '-C',
    root,
    'diff',
    '--no-color',
    '--no-ext-diff',
    '-U2',
    range ?? 'HEAD',
    '--',
    relative,
  ])
  return output ? { hunks: parseDiff(output) } : {}
}

async function attachDiffs($: EngineInterface, steps: Step[], range: string | undefined): Promise<void> {
  const byFile = new Map<string, Step[]>()
  for (const step of steps) {
    byFile.set(step.file, [...(byFile.get(step.file) ?? []), step])
  }
  await Promise.all(
    [...byFile].map(async ([file, fileSteps]) => {
      const diff = await diffForFile($, file, range).catch(() => ({}) as FileDiff)
      for (const step of fileSteps) {
        step.diff = diff.addedLines
          ? addedDiff(diff.addedLines, step.line, step.endLine ?? step.line)
          : diffForRange(diff.hunks ?? [], step.line, step.endLine ?? step.line)
      }
    }),
  )
}

async function attachSources($: EngineInterface, steps: Step[]): Promise<void> {
  const byFile = new Map<string, Step[]>()
  for (const step of steps) {
    byFile.set(step.file, [...(byFile.get(step.file) ?? []), step])
  }
  await Promise.all(
    [...byFile].map(async ([file, fileSteps]) => {
      let text: string
      try {
        text = await $.fs.read(file)
      } catch {
        return
      }
      const lines = text.split(/\r?\n/)
      for (const step of fileSteps) {
        const start = Math.max(1, step.line)
        const end = Math.min(lines.length, step.endLine ?? step.line)
        if (end >= start) {
          step.source = lines.slice(start - 1, end).join('\n')
        }
      }
    }),
  )
}

async function watchedRepos($: EngineInterface): Promise<string[]> {
  const folders = new Set([await $.session.cwd(), ...(await freshWindowFolders($))])
  const roots = await Promise.all([...folders].map((folder) => git($, ['-C', folder, 'rev-parse', '--show-toplevel'])))
  return [...new Set(roots.map((root) => root?.trim()).filter((root): root is string => Boolean(root)))]
}

function dirtyPaths(statusZ: string): string[] {
  const fields = statusZ.split('\0')
  const paths: string[] = []
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i] ?? ''
    if (field.length < 4) {
      continue
    }
    const index = field[0]
    const worktree = field[1]
    if (index === 'R' || index === 'C') {
      i++
    }
    if (index !== 'D' && worktree !== 'D') {
      paths.push(field.slice(3))
    }
  }
  return paths
}

async function snapshotRepo($: EngineInterface, root: string): Promise<[string, string][]> {
  const status = await git($, ['-C', root, 'status', '--porcelain=v1', '-z', '--untracked-files=all'])
  const paths = status === undefined ? [] : dirtyPaths(status).slice(0, MAX_SNAPSHOT_FILES_PER_REPO)
  if (paths.length === 0) {
    return []
  }
  const hashed = await git($, ['-C', root, 'hash-object', '--stdin-paths'], `${paths.join('\n')}\n`)
  const hashes = hashed?.trim().split('\n') ?? []
  if (hashes.length !== paths.length) {
    return []
  }
  return paths.map((path, i): [string, string] => [`${root}/${path}`, hashes[i] ?? ''])
}

async function snapshotWorkingTrees($: EngineInterface): Promise<Snapshot> {
  const repos = await watchedRepos($)
  const entries = await Promise.all(repos.map((root) => snapshotRepo($, root).catch(() => [])))
  return new Map(entries.flat())
}

async function recordChangesSince($: EngineInterface, pending: Promise<Snapshot>): Promise<void> {
  const before = await pending
  const after = await snapshotWorkingTrees($)
  const changed = [...after].filter(([file, hash]) => before.get(file) !== hash).map(([file]) => file)
  for (const file of changed) {
    changedFiles.add(file)
  }
  if (changed.length > 0) {
    $.ui.log(`${PLUGIN}: files changed this turn outside Edit/Write: ${changed.join(', ')}`, { to: 'debug' })
  }
}

const quoteArg = (value: string) => (/[\s"']/.test(value) ? JSON.stringify(value) : value)

async function startAutoTour($: EngineInterface): Promise<void> {
  const files = [...changedFiles]
  changedFiles.clear()
  const cwd = await $.session.cwd()
  const existing: string[] = []
  for (const file of files) {
    if (await $.fs.exists(file)) {
      existing.push(file)
    }
  }
  if (existing.length === 0) {
    return
  }
  const visible = await filesOpenInPlayer($, existing)
  if (visible.length === 0) {
    const names = existing.map((file) => file.split('/').pop()).slice(0, 3).join(', ')
    const editor = await readEditor($)
    $.ui.toast(
      `Braniac skipped the tour: no ${playerName(editor)} window has ${names} open. ${playerHint(editor)} Run ${SETUP_COMMAND} for the steps, or /braniac:tour to try again.`,
      { timeoutMs: 10_000 },
    )
    return
  }
  const args = visible.map((file) => quoteArg(isInside(file, cwd) ? file.slice(cwd.length + 1) : file))
  $.clock.after(AUTO_TOUR_DELAY_MS, () => {
    void $.command.run({ command: `${PLUGIN}:tour`, args: `--auto ${args.join(' ')}` }).catch(() => undefined)
  })
}

const START_TOUR_TOOL = {
  name: 'start_tour',
  description:
    'Play a guided code tour in the Braniac player (the VS Code extension or the CLI browser sidebar): it opens each file, highlights each step\'s block of code and shows the explanation, the added and removed lines as a diff, the full code and navigation in the Braniac sidebar. Steps are grouped into sections by what the code does and play in the order given. The tour can end with free-recall questions and optional puzzles. Pass continues: true when the new tour is a follow-up to the tour already playing (it replaces it instead of queueing); pass continues: false for separate work. Returns whether a player picked the tour up.',
  inputSchema: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'At most 6 words, e.g. "Retry logic for uploads".' },
      overview: { type: 'string', description: '"What you\'ve built": first where the change sits in the system, in plain words for a reader who has never seen this repo, then what it does and the problem it solves; for a new rule or pattern, its payoff in one clause. 2–3 sentences, at most 70 words. Markdown; a Mermaid diagram only if it replaces words.' },
      range: { type: 'string', description: 'Optional git range the tour was built from, e.g. "main...HEAD" or a commit. The player uses it to show each step as a diff. Leave it out when the tour covers uncommitted changes.' },
      continues: {
        type: 'boolean',
        description:
          'Whether this tour continues the tour already playing: true when it refines or extends the same change or task (call tour_position first to compare), false when it is a separate piece of work that should play after the playing tour. Leave it out when no tour is playing or you cannot tell.',
      },
      sections: {
        type: 'array',
        items: SECTION_SCHEMA,
        minItems: 1,
        description: 'The steps, grouped by what the code does (data layer, API, UI, tests, tooling…), in the order that reads best: usually foundations first (types, data), then logic and API, then UI, then tests and tooling. One section when the change has one concern.',
      },
      glossary: GLOSSARY_SCHEMA,
      recall: RECALL_SCHEMA,
      activities: ACTIVITIES_SCHEMA,
    },
    required: ['title', 'sections'],
  },
  isDeferred: false,
}

const SAY_TOOL = {
  name: 'say',
  description:
    'Show a message (an answer to a question, a clarification, or feedback on a quiz activity) in the Braniac sidebar, and highlight the code it is about. Anchored at file and line range, or at the step the user is on when left out. When replying to a [Braniac activity check] prompt, also pass activity with the id and a verdict so Braniac can lock it in or offer another try.',
  inputSchema: {
    type: 'object',
    properties: {
      text: { type: 'string', description: 'The answer, at most 40 words: answer the question and stop. Markdown with `inline code` for identifiers; an inline SQL fragment starts its code with `sql:` (the marker is stripped), e.g. `sql:WHERE id = 1`; a fenced code snippet labelled with its language only if it is 1–3 lines and says it better than words. For activity feedback, at most 50 words.' },
      file: { type: 'string', description: 'Absolute path of the file the answer is about.' },
      line: { type: 'number', description: '1-based first line of the code the answer is about.' },
      endLine: { type: 'number', description: '1-based last line, when the answer is about several lines.' },
      activity: {
        type: 'object',
        description: 'Only for a [Braniac activity check] reply: which activity was checked and whether the answer is correct.',
        properties: {
          id: { type: 'string', description: 'The activity id from the check prompt.' },
          verdict: {
            type: 'string',
            enum: [...VERDICTS],
            description: 'correct locks the activity in; close keeps it open and tells the user they are nearly there; retry keeps it open and invites another answer.',
          },
        },
        required: ['id', 'verdict'],
      },
      glossary: GLOSSARY_SCHEMA,
    },
    required: ['text'],
  },
  isDeferred: false,
}

const LEARNER_PROFILE_TOOL = {
  name: 'learner_profile',
  description:
    "The developer's experience level and topics of interest, set in the Braniac sidebar. Call it before writing a Braniac tour (it can change between tours) and adapt the tour to it as the braniac:voice skill's \"Topics of interest\" section says.",
  inputSchema: { type: 'object', properties: {} },
  isDeferred: false,
}

const TOUR_POSITION_TOOL = {
  name: 'tour_position',
  description:
    'Which step of the code tour the user is looking at in the Braniac player right now: the file, line, code and explanation. Use it when the user asks about "this line" in the terminal. It also returns the playing tour\'s id, title, overview and files: call it before start_tour to decide whether the new tour continues that tour and pass continues.',
  inputSchema: { type: 'object', properties: {} },
  isDeferred: false,
}

const SETUP_TOOL = {
  name: 'setup',
  description:
    'Save which editor the user uses for Braniac tours and return the setup steps for it. Call it from the /braniac:setup skill after the user picks VS Code, the Claude Code CLI or another editor; call it without editor to read the saved choice and its steps.',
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
}

async function registerTools($: EngineInterface): Promise<void> {
  await Promise.all([
    $.tool.register(START_TOUR_TOOL),
    $.tool.register(SAY_TOOL),
    $.tool.register(LEARNER_PROFILE_TOOL),
    $.tool.register(TOUR_POSITION_TOOL),
    $.tool.register(SETUP_TOOL),
  ])
}

export const register: Register = (on, options) => {
  const isAutoTourOn = options.autoTour !== false

  on('turn.start', ($, e, next) => {
    if (isAutoTourOn && e.agentId === undefined) {
      turnSnapshot = snapshotWorkingTrees($).catch(() => new Map())
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (!isAutoTourOn || e.agentId !== undefined) {
      return result
    }
    const pending = turnSnapshot
    turnSnapshot = undefined
    if (pending) {
      await recordChangesSince($, pending).catch(() => undefined)
    }
    if (e.reason === 'answer' && changedFiles.size > 0) {
      await startAutoTour($).catch(() => undefined)
    }
    return result
  }).catch(($, e, next) => next(e))

  on('tool.run', { tool: 'Edit' }, ($, e, next) =>
    trackEdit(e.file_path, () => next(e)),
  ).catch(($, e, next) => next(e))

  on('tool.run', { tool: 'Write' }, ($, e, next) =>
    trackEdit(e.file_path, () => next(e)),
  ).catch(($, e, next) => next(e))

  on('session.start', async ($, e, next) => {
    await registerTools($)
    await offerSetup($).catch(() => undefined)

    lastQuestionId = (await readJson<Question>($, `${await sessionDir($)}/question.json`))?.id
    $.clock.every(POLL_MS, () => {
      void pollQuestions($).catch(() => undefined)
    })

    return next(e)
  })

  on('tool.run', { tool: 'mcp__braniac__start_tour' }, async ($, e, next) => {
    const input = e as unknown as Record<string, unknown>
    const editor = await readEditor($)
    const parsed = toSections(input, await $.session.cwd())
    if (typeof parsed === 'string') {
      return { deny: parsed }
    }
    const { sections, steps } = parsed
    const range = str(input.range)?.trim()
    if (range !== undefined && (range.startsWith('-') || /\s/.test(range))) {
      return { deny: 'range must be a git range such as main...HEAD' }
    }
    await attachDiffs($, steps, range).catch(() => undefined)
    await attachSources($, steps).catch(() => undefined)
    const recall = toRecall(input.recall)
    const activities = toActivities(input.activities, steps)
    const continues = typeof input.continues === 'boolean' ? input.continues : undefined

    const dir = await sessionDir($)
    const createdAt = await $.clock.now()
    const id = `tour-${createdAt}`
    const title = str(input.title) ?? 'Code tour'
    const tour = JSON.stringify({
        id,
        sessionId: await $.session.id(),
        title,
        cwd: await $.session.cwd(),
        overview: str(input.overview),
        createdAt,
        ...(continues !== undefined ? { continues } : {}),
        glossary: toGlossary(input.glossary),
        sections,
        steps,
        recall,
        ...(activities.length > 0 ? { activities } : {}),
      })
    await $.fs.write(`${dir}/history/${id}.json`, tour)
    await recordSession($, dir, createdAt).catch(() => undefined)
    await $.fs.write(`${dir}/tour.json`, tour)

    for (let i = 0; i < PICKUP_TRIES; i++) {
      await $.clock.sleep(PICKUP_WAIT_MS, { signal: next.signal })
      const position = await readJson<Position>($, `${dir}/position.json`)
      if (position?.tourId === id) {
        return {
          result: `The tour "${title}" (${sections ? `${sections.length} sections, ` : ''}${steps.length} steps${activities.length > 0 ? `, ${activities.length} activities` : ''}) is playing in ${editor ? playerName(editor) : 'the Braniac player'}. The user moves through it with the Back/Next buttons in the player (or its CodeLens, in an editor), Alt+] / Alt+[ (Option on macOS), and asks questions from the Ask Braniac bar (Alt+/) or here in the terminal.`,
        }
      }
    }

    return {
      result: `The tour was written to ${dir}/tour.json, but no ${editor ? playerName(editor) : 'Braniac'} window picked it up within ${(PICKUP_TRIES * PICKUP_WAIT_MS) / 1000}s. Tell the user to make sure the Braniac player is installed and the project is open in that player. ${playerHint(editor)} Run ${SETUP_COMMAND} for the steps; it plays the tour as soon as it starts, if that is within 10 minutes.`,
    }
  }).catch(failed)

  on('tool.run', { tool: 'mcp__braniac__say' }, async ($, e) => {
    const input = e as unknown as Record<string, unknown>
    const text = str(input.text)
    if (!text) {
      return { deny: 'text is required' }
    }

    const dir = await sessionDir($)
    const position = await readJson<Position>($, `${dir}/position.json`)
    const givenFile = str(input.file)
    const file = givenFile ? absolute(givenFile, await $.session.cwd()) : position?.file
    const givenLine = lineNumber(input.line)
    const line = givenLine ?? position?.line
    const givenEnd = lineNumber(input.endLine)
    const endLine =
      givenLine === undefined ? position?.endLine : givenEnd !== undefined && givenEnd > givenLine ? givenEnd : undefined
    const at = await $.clock.now()
    const pending = await readJson<Question>($, `${dir}/question.json`)
    const pendingActivity =
      pending?.activity && at - (pending.askedAt ?? 0) < 5 * 60 * 1000 ? pending.activity : undefined
    const rawActivity =
      input.activity && typeof input.activity === 'object' && !Array.isArray(input.activity)
        ? (input.activity as Record<string, unknown>)
        : undefined
    const activityId = str(rawActivity?.id)
    const verdict = VERDICTS.find((candidate) => candidate === rawActivity?.verdict) as Verdict | undefined
    const activity =
      activityId && verdict
        ? { id: activityId, verdict }
        : pendingActivity
          ? { id: pendingActivity.id, verdict: 'retry' as const }
          : undefined
    await $.fs.write(
      `${dir}/answer.json`,
      JSON.stringify({
        id: `answer-${at}`,
        text,
        file,
        line,
        endLine,
        glossary: toGlossary(input.glossary),
        ...(activity ? { activity } : {}),
        at,
      }),
    )

    const editor = await readEditor($)
    return {
      result: `Shown in ${editor ? playerName(editor) : 'the Braniac player'}${file ? ` at ${file}:${lineSpan(line ?? 1, endLine)}` : ''}.`,
    }
  }).catch(failed)

  on('tool.run', { tool: 'mcp__braniac__learner_profile' }, async $ => ({
    result: interestsText(await readProfile($).catch(() => undefined), true),
  })).catch(failed)

  on('tool.run', { tool: 'mcp__braniac__setup' }, async ($, e) => {
    const input = e as unknown as Record<string, unknown>
    const requested = str(input.editor)
    const editor = requested === undefined ? undefined : EDITORS.find((known) => known === requested)
    if (requested !== undefined && editor === undefined) {
      return { deny: 'editor must be "vscode", "cli" or "other"' }
    }
    if (editor !== undefined && !(await saveEditor($, editor))) {
      return { deny: 'Braniac could not save the editor choice.' }
    }
    return { result: setupText(editor ?? (await readEditor($))) }
  }).catch(() => ({ deny: 'Braniac could not save the editor choice.' }))

  on('tool.run', { tool: 'mcp__braniac__tour_position' }, async $ => {
    const playing = await playingTour($)
    if (!playing) {
      return { result: 'No tour is running in the Braniac player.' }
    }
    const { position, tour } = playing
    const step = position.step === undefined ? undefined : tour.steps?.[position.step - 1]
    const section = step?.section !== undefined ? tour.sections?.[step.section] : undefined
    return {
      result: JSON.stringify(
        {
          tourId: tour.id,
          tourTitle: tour.title,
          overview: tour.overview,
          files: [...new Set((tour.steps ?? []).map((candidate) => candidate.file))],
          step: position.step,
          total: position.total,
          file: position.file,
          line: position.line,
          endLine: position.endLine,
          code: position.code,
          section: section?.title,
          title: step?.title,
          what: step?.what,
          explain: step?.explain,
          complexity: step?.complexity,
          note: step?.note,
        },
        null,
        2,
      ),
    }
  }).catch(failed)
}
