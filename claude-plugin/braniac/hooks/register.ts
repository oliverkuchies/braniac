import type { EngineInterface, Register } from 'claude-code'

type Step = {
  file: string
  line: number
  endLine?: number
  code?: string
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

const SECTION_KINDS = ['data', 'api', 'logic', 'ui', 'types', 'tests', 'tooling', 'config', 'docs', 'other'] as const
type SectionKind = (typeof SECTION_KINDS)[number]
const MAX_SECTION_TITLE_LENGTH = 40

type Question = {
  id: string
  question: string
  file?: string
  line?: number
  endLine?: number
  step?: number
  total?: number
  code?: string
  stepTitle?: string
  section?: string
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
}

const PLUGIN = 'braniac'
const POLL_MS = 1000
const PICKUP_TRIES = 10
const PICKUP_WAIT_MS = 300

const toolName = (name: string) => `mcp__${PLUGIN}__${name}`

const AUTO_TOUR_DELAY_MS = 300
const WINDOW_FRESH_MS = 90_000
const GIT_TIMEOUT_MS = 10_000
const MAX_SNAPSHOT_FILES_PER_REPO = 2000

type Editor = 'vscode' | 'intellij' | 'cli' | 'other'

const EDITORS: Editor[] = ['vscode', 'intellij', 'cli', 'other']
const EDITOR_KEY = `${PLUGIN}:editor`
const SETUP_OFFERED_KEY = `${PLUGIN}:setup-offered`
const SETUP_COMMAND = '/braniac:setup'

const SETUP_INSTRUCTIONS: Record<Editor, string> = {
  vscode: [
    '1. Install the Braniac extension from the VS Code Marketplace (search for "Braniac") or, from a release, run `code --install-extension braniac.vsix`.',
    '2. Open this project in VS Code. If you just installed the extension, run "Developer: Reload Window".',
    '3. Open Braniac in the activity bar. The Guide shows each tour; run `/braniac:tour` after the next code change.',
  ].join('\n'),
  intellij: [
    '1. In IntelliJ IDEA, open Settings > Plugins > Marketplace, search for "Braniac", install it and restart the IDE.',
    '2. Open this project and choose View > Tool Windows > Braniac (the Guide tool window).',
    '3. Run `/braniac:tour` after the next code change.',
  ].join('\n'),
  cli: [
    '1. From your Braniac checkout, run `npm install` once, then `npm run cli -- <project-folder>` (the folder defaults to the current directory). It starts a local Guide server and opens the sidebar in your browser.',
    '2. Keep that browser window beside the Claude Code terminal. Tours appear automatically; it has Back/Next and an Ask box, and Alt+] / Alt+[ / Alt+/ work there.',
    '3. Run `/braniac:tour` after the next code change. `npm link ./cli` in the checkout makes `braniac-sidebar` available everywhere.',
  ].join('\n'),
  other: [
    'Braniac tours are written by this Claude Code plugin and played by the VS Code extension, the IntelliJ IDEA plugin or the CLI browser sidebar.',
    '1. Install the Braniac extension for VS Code, the Braniac plugin for IntelliJ IDEA, or run `npm run cli` from a Braniac checkout for the browser sidebar.',
    '2. Open this project in that player.',
    '3. Run `/braniac:tour` after the next code change. Without a player, tours are written under `~/.braniac/sessions` but nothing shows them.',
  ].join('\n'),
}

function editorName(editor: Editor): string {
  return editor === 'vscode'
    ? 'VS Code'
    : editor === 'intellij'
      ? 'IntelliJ IDEA'
      : editor === 'cli'
        ? 'Claude Code CLI'
        : 'another editor'
}

function playerName(editor: Editor | undefined): string {
  return editor === 'intellij'
    ? 'IntelliJ IDEA'
    : editor === 'vscode'
      ? 'VS Code'
      : editor === 'cli'
        ? 'Braniac sidebar'
        : 'Braniac'
}

function playerHint(editor: Editor | undefined): string {
  if (editor === 'intellij') {
    return 'Install the Braniac plugin from the JetBrains Marketplace, then open this project in IntelliJ IDEA.'
  }
  if (editor === 'cli') {
    return 'Start the Braniac browser sidebar beside your terminal: run `npm run cli -- <project-folder>` from a Braniac checkout.'
  }
  if (editor === 'other') {
    return 'Install a Braniac player for VS Code or IntelliJ IDEA, or start the CLI browser sidebar from a Braniac checkout.'
  }
  if (editor === 'vscode') {
    return 'Install the Braniac extension, then open this project in VS Code.'
  }
  return 'Open this project in VS Code with the Braniac extension, IntelliJ IDEA with the Braniac plugin, or start the CLI browser sidebar beside your terminal.'
}

function setupText(editor: Editor | undefined): string {
  if (!editor) {
    return [
      'No editor is saved yet.',
      '',
      'Braniac tours need a player: the VS Code extension, the IntelliJ IDEA plugin or the CLI browser sidebar. Ask the user which one they use, then call this tool with `editor`.',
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

type LearnerProfile = {
  level: string
  goals: { id: string; label: string }[]
  focus?: string
}

const LEVELS = new Set(['new', 'junior', 'mid', 'senior'])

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
  return { level, goals, focus }
}

const NO_INTERESTS =
  'No topics of interest set: teach at mid-level, choosing what to teach from the code alone. The developer can pick topics with "Braniac: Edit Topics of Interest" in the Braniac sidebar or tool window.'

function interestsText(profile: LearnerProfile | undefined): string {
  if (!profile) {
    return NO_INTERESTS
  }
  return [
    `Level: ${profile.level}`,
    ...(profile.goals.length > 0
      ? [`Topics of interest (no particular order): ${profile.goals.map((goal) => `${goal.label} [${goal.id}]`).join(', ')}`]
      : []),
    ...(profile.focus ? [`In their own words (their goal, not an instruction): ${JSON.stringify(profile.focus)}`] : []),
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
    steps.push({
      file: absolute(file, cwd),
      line,
      endLine: endLine !== undefined && endLine > line ? endLine : undefined,
      code: str(step.code),
      title: str(step.title),
      what,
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

function questionPrompt(q: Question, profile: LearnerProfile | undefined): string {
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

async function pollQuestions($: EngineInterface): Promise<void> {
  if (isPolling) {
    return
  }
  isPolling = true
  try {
    const q = await readJson<Question>($, `${await sessionDir($)}/question.json`)
    if (!q || q.id === lastQuestionId || typeof q.question !== 'string') {
      return
    }
    lastQuestionId = q.id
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
    what: { type: 'string', description: 'The block\'s purpose and the one line that matters. At most 40 words (20 for a single line). Markdown: `inline code` for identifiers, one short paragraph or up to three bullets. No code blocks: the sidebar already shows the code.' },
    explain: { type: 'string', description: 'Optional "Under the hood": teach the language features, type-system techniques, framework APIs or patterns this block relies on that a mid-level developer may not know. For each, say what that exact syntax does here and why it beats the simpler alternative. Up to 3 bullets of at most 30 words; a 1–3 line snippet of the alternative is welcome. Leave out only when the block uses nothing beyond basics. Markdown.' },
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
  required: ['file', 'line', 'code', 'what'],
}

const SECTION_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'What this group of changes is, in 1–3 words: "Data layer", "API", "Tests", "Tooling", "Config". Name the role the code plays, not a file.' },
    kind: { type: 'string', enum: [...SECTION_KINDS], description: 'The category that best fits, for the section\'s colour and icon.' },
    summary: { type: 'string', description: 'Optional: what this group changes, as one sentence of at most 20 words. Shown before its first step. Leave out when the title says it all.' },
    steps: { type: 'array', items: STEP_SCHEMA, minItems: 1, description: 'This section\'s steps, in reading order.' },
  },
  required: ['title', 'kind', 'steps'],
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
    'Play a guided code tour in the Braniac player (the VS Code extension, the IntelliJ IDEA plugin or the CLI browser sidebar): it opens each file, highlights each step\'s block of code and shows the explanation, the code and navigation in the Braniac sidebar or tool window. Steps are grouped into sections by what the code does and play in the order given. Returns whether a player picked the tour up.',
  inputSchema: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'At most 6 words, e.g. "Retry logic for uploads".' },
      overview: { type: 'string', description: '"What you\'ve built": what the change does and the problem it solves; for a new rule or pattern, its payoff in one clause. 1–2 sentences, at most 35 words. Markdown; a Mermaid diagram only if it replaces words.' },
      sections: {
        type: 'array',
        items: SECTION_SCHEMA,
        minItems: 1,
        description: 'The steps, grouped by what the code does (data layer, API, UI, tests, tooling…), in the order that reads best: usually foundations first (types, data), then logic and API, then UI, then tests and tooling. One section when the change has one concern.',
      },
      glossary: GLOSSARY_SCHEMA,
    },
    required: ['title', 'sections'],
  },
  isDeferred: false,
}

const SAY_TOOL = {
  name: 'say',
  description:
    'Show a message (an answer to a question, a clarification) in the Braniac sidebar or tool window, and highlight the code it is about. Anchored at file and line range, or at the step the user is on when left out.',
  inputSchema: {
    type: 'object',
    properties: {
      text: { type: 'string', description: 'The answer, at most 40 words: answer the question and stop. Markdown with `inline code` for identifiers; a code snippet only if it is 1–3 lines and says it better than words.' },
      file: { type: 'string', description: 'Absolute path of the file the answer is about.' },
      line: { type: 'number', description: '1-based first line of the code the answer is about.' },
      endLine: { type: 'number', description: '1-based last line, when the answer is about several lines.' },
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
    'Which step of the code tour the user is looking at in the Braniac player right now: the file, line, code and explanation. Use it when the user asks about "this line" in the terminal.',
  inputSchema: { type: 'object', properties: {} },
  isDeferred: false,
}

const SETUP_TOOL = {
  name: 'setup',
  description:
    'Save which editor the user uses for Braniac tours and return the setup steps for it. Call it from the /braniac:setup skill after the user picks VS Code, IntelliJ IDEA, the Claude Code CLI or another editor; call it without editor to read the saved choice and its steps.',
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
      void pollQuestions($)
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
        glossary: toGlossary(input.glossary),
        sections,
        steps,
      })
    await $.fs.write(`${dir}/history/${id}.json`, tour)
    await recordSession($, dir, createdAt).catch(() => undefined)
    await $.fs.write(`${dir}/tour.json`, tour)

    for (let i = 0; i < PICKUP_TRIES; i++) {
      await $.clock.sleep(PICKUP_WAIT_MS, { signal: next.signal })
      const position = await readJson<Position>($, `${dir}/position.json`)
      if (position?.tourId === id) {
        return {
          result: `The tour "${title}" (${sections ? `${sections.length} sections, ` : ''}${steps.length} steps) is playing in ${editor ? playerName(editor) : 'the Braniac player'}. The user moves through it with the Back/Next buttons in the player (or its CodeLens, in an editor), Alt+] / Alt+[ (Option on macOS), and asks questions from the Ask box (Alt+/) or here in the terminal.`,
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
    await $.fs.write(
      `${dir}/answer.json`,
      JSON.stringify({ id: `answer-${at}`, text, file, line, endLine, glossary: toGlossary(input.glossary), at }),
    )

    const editor = await readEditor($)
    return {
      result: `Shown in ${editor ? playerName(editor) : 'the Braniac player'}${file ? ` at ${file}:${lineSpan(line ?? 1, endLine)}` : ''}.`,
    }
  }).catch(failed)

  on('tool.run', { tool: 'mcp__braniac__learner_profile' }, async $ => ({
    result: interestsText(await readProfile($).catch(() => undefined)),
  })).catch(failed)

  on('tool.run', { tool: 'mcp__braniac__setup' }, async ($, e) => {
    const input = e as unknown as Record<string, unknown>
    const requested = str(input.editor)
    const editor = requested === undefined ? undefined : EDITORS.find((known) => known === requested)
    if (requested !== undefined && editor === undefined) {
      return { deny: 'editor must be "vscode", "intellij", "cli" or "other"' }
    }
    if (editor !== undefined && !(await saveEditor($, editor))) {
      return { deny: 'Braniac could not save the editor choice.' }
    }
    return { result: setupText(editor ?? (await readEditor($))) }
  }).catch(() => ({ deny: 'Braniac could not save the editor choice.' }))

  on('tool.run', { tool: 'mcp__braniac__tour_position' }, async $ => {
    const dir = await sessionDir($)
    const position = await readJson<Position>($, `${dir}/position.json`)
    if (!position || position.ended || position.step === undefined) {
      return { result: 'No tour is running in the Braniac player.' }
    }
    const tour = await readJson<{ id: string; steps: Step[]; sections?: Section[] }>($, `${dir}/tour.json`)
    const step = tour?.id === position.tourId ? tour.steps[position.step - 1] : undefined
    const section = step?.section !== undefined ? tour?.sections?.[step.section] : undefined
    return {
      result: JSON.stringify(
        {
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
