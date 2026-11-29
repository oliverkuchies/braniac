# Braniac handover

Braniac turns AI-assisted coding into a guided code review. After Claude Code finishes a turn that changed files, Braniac builds a block-by-block tour of those changes and plays it in your editor (or a browser beside your terminal): each block is highlighted, and a sidebar, tool window or browser window explains it in a friendly senior-engineer voice, with an opinion, diagrams, terminology tooltips, and an Ask command that sends questions back to Claude. The VS Code extension, the IntelliJ IDEA plugin and the CLI browser sidebar are three players for the same tours.

They talk through files in `~/.braniac/`:

| Half | Where | Installed as |
|---|---|---|
| Claude Code plugin | `claude-plugin/braniac/` | `braniac@braniac` (local marketplace at this repo's root), version 0.20.0 |
| VS Code extension | repo root (`src/`, `package.json`) | `local.braniac`, version 0.17.15 |
| IntelliJ IDEA plugin | `intellij/` | `dev.braniac.intellij`, version 0.1.0 |
| CLI browser sidebar | `cli/` | `node cli/bin/braniac.cjs <folder>`, or `braniac-sidebar` after `npm link ./cli` |
| Shared Guide | `shared/` | built into all three players |

The repo lives at <https://github.com/oliverkuchies/braniac> and is licensed under the MIT licence.

## Repository layout

```
braniac/
├── LICENSE                             MIT licence
├── README.md                           Open-source overview, install and test commands
├── .claude-plugin/marketplace.json     Local marketplace listing the plugin
├── claude-plugin/braniac/              Claude Code plugin
│   ├── .claude-plugin/plugin.json      Manifest, userConfig (autoTour)
│   ├── hooks/hooks.json                Points at register.ts
│   ├── hooks/register.ts               Hooks module: edit tracking, auto tour, tools, question relay, editor setup
│   ├── tests/setup.test.ts             First-run offer, saved editor, setup instructions
│   └── skills/
│       ├── setup/SKILL.md              /braniac:setup, ask for the editor and show its steps
│       ├── tour/SKILL.md               /braniac:tour, how to build a tour
│       └── voice/SKILL.md              braniac:voice, the teaching persona (model-loaded only)
├── shared/                             Editor-independent Guide (TypeScript)
│   ├── protocol.ts                     Bridge types, SectionKind, PluginStatus
│   ├── model.ts                        COMMANDS, guide state types, sectionsOf/sectionAt
│   ├── topics.ts                       Levels, topics, toProfile, levelLabel
│   ├── tourExchanges.ts                Questions, answers, updates, timeouts, saved Q&A
│   ├── labels.ts                       Path basenames and line labels
│   ├── historyTypes.ts                 HistorySession/HistoryTour types, cleanTitle
│   ├── sqlTerms.ts                     Built-in SQL keyword, function and type definitions
│   ├── html.ts                         escapeHtml and inline SVG icons
│   ├── guideHtml.ts                    Guide content renderers (renderState)
│   ├── guidePage.ts                    Guide and diagram page shells
│   ├── guideCss.ts                     Guide and diagram CSS
│   ├── guideScripts.ts                 Client scripts (Mermaid, glossary, SQL, UI)
│   ├── browserMarkdown.ts              markdown-it + highlight.js renderer for non-VS Code hosts
│   ├── host.ts                         GuidePayload → GuideState for embedded hosts
│   ├── browserApp.ts                   Renderer script shared by the IntelliJ page and the browser
│   ├── cli/                            Browser page shell, server bridge and standalone theme
│   │   ├── page.ts                     Injects the SSE/ask-bar bridge into guidePageHtml
│   │   └── theme.ts                    Dark/light --vscode-* palette for a plain browser
│   └── intellij/                       esbuild entry points: app.ts (renderer), page.ts (HTML template)
├── src/                                VS Code extension (TypeScript)
│   ├── extension.ts                    Activation and wiring
│   ├── braniacPaths.ts                 The ~/.braniac file locations
│   ├── bridge.ts                       Re-exports protocol types; JSON IO and workspace checks
│   ├── bridgeWatcher.ts                Polls ~/.braniac/sessions for tours and answers
│   ├── presence.ts                     Writes ~/.braniac/windows/<id>.json heartbeat
│   ├── profile.ts                      ProfileStore: reads/writes ~/.braniac/profile.json
│   ├── tour.ts                         TourController: navigation, ask/answer, replay, CodeLens, hover
│   ├── tourUtils.ts                    Step lookup, code extraction, editor-specific labels
│   ├── history.ts                      Reads past tours per session, filtered to the workspace
│   ├── sidebar.ts                      GuideView: webview wiring, messages, past-tour picker
│   ├── webview.ts                      VS Code Markdown rendering, page options and nonces
│   ├── onboarding.ts                   First-run topics offer and dismissal key
│   ├── claudePlugin.ts                 Detects the Claude plugin's install/enabled state
│   └── spotlight.ts                    Yellow line highlight for the current step
├── intellij/                           IntelliJ IDEA plugin (Kotlin, JCEF)
│   ├── build.gradle.kts                IntelliJ Platform Gradle plugin, web-asset task
│   ├── src/main/resources/META-INF/    plugin.xml
│   └── src/main/kotlin/dev/braniac/intellij/
│       ├── BraniacService.kt           Polling, presence, payloads, guide messages
│       ├── TourController.kt           Navigation, highlight, ask/answer, saved Q&A
│       ├── GuidePanel.kt               JCEF browser and JS bridge
│       ├── HistoryStore.kt             Past-tour scan, replay and quick pick
│       ├── BraniacTheme.kt             IntelliJ colours and fonts as --vscode-* variables
│       └── actions/                    Menu, shortcuts and actions
├── cli/                                Browser sidebar for terminals (Node, no runtime deps)
│   ├── main.ts                         Argument parsing, server start, browser launch, signals
│   ├── server.ts                       HTTP/SSE server, message handling, plugin polling, heartbeat
│   ├── player.ts                       Tour playback, Ask/Answer, replay, profile and CLI prefs
│   ├── history.ts                      Node port of the past-tour scan and cwd grouping
│   ├── files.ts                        Step line resolution, code range and language detection
│   ├── pluginStatus.ts                 Claude plugin installed/enabled detection without vscode
│   ├── profileStore.ts                 Reads/writes ~/.braniac/profile.json
│   └── bin/braniac.cjs                 `braniac-sidebar` launcher (checks the build)
├── test/                               node:test unit tests for the pure modules
├── e2e/                                Playwright Test end-to-end suite: onboarding/, annotation/, questions/, history/, plugin/, bridge/, home/
├── playwright.config.ts                Serial Playwright config: real VS Code via Electron, isolated HOME per test
├── media/
│   ├── braniac.svg                     Activity bar icon: brain with glasses and a </> badge, one colour (a mask filled with currentColor)
│   ├── icon.svg                        Source of the extension icon (excluded from the .vsix)
│   ├── icon.png                        Extension icon, 256 px, rendered from icon.svg with headless Chrome
│   └── mermaid.min.js                  Copied from node_modules at build time (gitignored)
├── .storybook/                         Storybook 10 (html-vite) config: theme toolbar, media as static dir
├── stories/                            Stories for the Guide; support/ holds the iframe host, themes, Markdown, demo scenes
├── fixtures/demo/                      Demo sample: uploads-service/ (the code both sides tour) + tour.json shared by stories and screenshots
├── scripts/build-intellij.mjs          esbuild step for the IntelliJ web assets
├── scripts/build-cli.mjs               esbuild step for the browser sidebar assets (out/cli/client)
├── scripts/screenshots/                Capture scripts: stories.mjs, vscode.mjs (real VS Code via Playwright Electron), claude.mjs
├── site/                               Astro promo site (landing page, store links, screenshots)
├── store/                              Generated store assets: vscode/, claude/, stories/
├── package.json                        Extension manifest and build scripts
└── braniac-0.17.15.vsix                 Last packaged build (gitignored)
```

## How it works end to end

```mermaid
sequenceDiagram
    participant C as Claude Code session
    participant P as braniac plugin
    participant F as ~/.braniac
    participant V as VS Code / IntelliJ / CLI player
    C->>P: turn.start
    P->>P: snapshot dirty files (git status + hash-object) per watched repo
    C->>P: Edit / Write succeeds (tool.run)
    P->>P: add file to changedFiles
    C->>P: turn.complete (reason: answer)
    P->>F: read windows/*.json (fresh, folder contains file?)
    P->>C: $.command.run("/braniac:tour --auto files")
    C->>C: loads braniac:voice, reads diff, writes steps
    C->>P: mcp__braniac__start_tour
    P->>F: sessions/<id>/tour.json
    V->>F: polls every 750 ms, picks up tour.json
    V->>F: sessions/<id>/position.json
    P-->>C: tool result "tour is playing"
    V->>F: question.json (Ask command)
    P->>F: polls every 1 s, reads question.json
    P->>C: $.prompt.submit("[Braniac question from VS Code] …")
    C->>P: mcp__braniac__say
    P->>F: answer.json
    V->>F: picks up answer.json, shows it in the sidebar
```

### When the automatic tour runs

All of these must hold at the end of a turn:

1. The Claude session has the current plugin loaded (new session, or `/reload-plugins`).
2. Claude changed files in that turn, either with its **Edit or Write** tools (subagents included) or any other way inside a watched git repository (Bash `sed`, scripts, `cat > file`, formatters, `git checkout`…). A watched repository is the git root of the session's working directory or of any workspace folder of a fresh player window. Since 0.16.0.
3. The turn ended normally (`turn.complete` with `reason: 'answer'`, main loop only).
4. A VS Code window running extension 0.7+, an IntelliJ window running the Braniac plugin, or the CLI browser sidebar has heartbeated in the last 90 s, and one of the changed files is inside one of its workspace folders.
5. The plugin option `autoTour` is on (default).

If condition 4 fails, Claude Code shows a 10-second toast explaining why the tour was skipped and how to install the player for the saved editor. Files from an interrupted turn carry over to the next completed one. Nothing happens in the editor *during* a turn: the live edit-following feature was removed in 0.9.0 by request.

## Bridge protocol (`~/.braniac/`)

All files are JSON. The extension writes atomically (temp file + rename); a reader that fails to parse retries on the next poll.

| File | Written by | Purpose |
|---|---|---|
| `windows/<editor instance id>.json` | extension/plugin, every 30 s | `{ folders: string[], at: epochMs }`. Deleted on deactivate. |
| `sessions/<claude sessionId>/tour.json` | plugin (`start_tour`) | The tour (below). Extension ignores tours older than 10 minutes on first sight. |
| `sessions/<id>/position.json` | extension | Current step: `{ tourId, step, total, file, line, endLine, code, title, updatedAt }`, or `{ tourId, ended: true }`. `start_tour` waits up to 3 s for this to confirm pickup. |
| `sessions/<id>/question.json` | extension (Ask) | `{ id, tourId?, question, file, line, endLine, step?, total?, code?, stepTitle?, askedAt }`. Plugin relays each new `id` once. |
| `sessions/<id>/answer.json` | plugin (`say`) | `{ id, text, file?, line?, endLine?, glossary?, at }`. Extension ignores answers older than its own start. |
| `sessions/<id>/session.json` | plugin (`start_tour`) | `{ sessionId, cwd, root?, title?, startedAt, updatedAt }`. `title` is the session's first real user prompt, computed once. |
| `sessions/<id>/history/<tourId>.json` | plugin (`start_tour`) | Permanent copy of every tour, same shape as `tour.json`. Written before `tour.json` so the extension's refresh sees it. |
| `sessions/<id>/history/<tourId>.qa.json` | extension | The tour's questions, answers and updates (`[{ id, question?, answer?, file?, line?, endLine?, glossary? }]`), rewritten on each ask and answer. |

Tour shape (`tour.json`):

```ts
{
  id, sessionId, title, createdAt,
  cwd?,        // project folder of the Claude session (0.10.0+)
  overview?,   // "What you've built" (Markdown, may hold a Mermaid block)
  benefit?, question?,   // legacy (before 0.12.0): still rendered for old tours, no longer written
                         // verdict ("Braniac's take") was removed in 0.13.0 and is ignored, even in old tours
  glossary?: { term, definition }[],
  sections?: { title, kind?, summary? }[],   // 0.15.0+; kind ∈ data|api|logic|ui|types|tests|tooling|config|docs|other
  steps: {
    section?,    // index into sections (0.15.0+); steps of a section are contiguous
    file, line, endLine?, code?,   // 1-based; code = first line, used to re-find moved lines (±40)
    title?, what, explain?, note?,   // explain = "Under the hood" (0.14.0+)
    complexity?: { time?, space?, note? },   // Big-O for algorithmic steps (plugin 0.17.0 / extension 0.16.0+)
    why?, take?, learn?, watch?   // legacy (before 0.12.0): still rendered, no longer written
  }[]
}
```

Outside `sessions/`, the extension also writes `~/.braniac/profile.json` (topics of interest, below): `{ version: 1, level: 'new'|'junior'|'mid'|'senior', goals: { id, label }[] (any number, unordered; normalised to the `TOPICS` order on load), focus?: string (≤ 300 chars), updatedAt }`. It is global, not per project.

Old `~/.flying-hero/` and `focus.json` files are obsolete and no longer read.

## Topics of interest (onboarding)

Since extension 0.17.0 / plugin 0.18.0, Braniac asks the developer what they want to learn and adapts every tour and answer to it.

- **Onboarding** is a wizard in the Guide sidebar (`renderOnboarding` in `guideHtml.ts`). First-run only, step 0 shows whether the Claude Code plugin is installed and on (see below), with a placeholder Install button that only shows a "coming soon" notification. Then three steps: experience level, then any number of topics of interest as checkboxes, in no order ("Select all" turns into "Clear all"), then an optional goal in their own words with a preview of the chosen topics as chips. It shows instead of the empty state while no profile exists and no tour is running, until saved or skipped (`braniac.onboardingDismissed` in global state). On first activation a notification offers it once (`braniac.onboardingOffered`).
- **Plugin detection** (`src/claudePlugin.ts`, polled every 3s): installed when `$CLAUDE_CONFIG_DIR` (default `~/.claude`) `plugins/installed_plugins.json` has a `braniac@*` entry that is user-scoped or whose `projectPath` is an open workspace folder; off when the last `enabledPlugins["braniac@…"]` across user `settings.json`, then each folder's `.claude/settings.json` and `.claude/settings.local.json`, is `false`. The status goes to the webview as a separate `plugin` field on the `render` message and is applied as `body[data-plugin]`, so a change does not re-render the wizard and lose the user's picks.
- **Plugin turned off**: `body[data-plugin="disabled"]` hides `#content` entirely and shows a static full-sidebar `.plugin-cover` (in `guidePageHtml`, outside the re-rendered content) telling the user to run `/plugin enable braniac@braniac`. No button. This covers onboarding, home and tours; the content comes back as soon as the status flips. **Plugin not installed**: every non-onboarding view starts with a warning card (`renderPluginWarning`) with a placeholder Install button (`installPlugin` message → "coming soon" notification). In both cases the Braniac activity-bar icon gets a `1` badge with a tooltip (`GuideView.updateBadge`), so it shows while the sidebar is closed.
- **Topics of interest card** (empty state, `renderInterests`): the level as a pill, the topics as chips (the topic's detail as a tooltip), and the own-words goal as a quote.
- **Shelved: ranked roadmap.** Until 0.17.4 the topics were a ranked "learning roadmap" (click order as priority, a numbered path with a "Main focus"). It was shelved by request until there is a clear gamification/progression design; the `goals` field name is a leftover from it, and older profiles with ranked goals still load (in `TOPICS` order).
- **Editing**: `Braniac: Edit Topics of Interest` (`braniac.profile.edit`, mortar-board icon in the Guide's title bar) or the Edit button on the "Topics of interest" card in the empty state. The wizard opens prefilled, with Cancel instead of Skip.
- **Topics and levels** are defined in `src/profile.ts` (`TOPICS`, `LEVELS`); `toProfile` validates what the webview sends. Adding a topic means adding its id to `TOPICS` and a row to the voice skill's topic table.
- **How it reaches the model**: the adaptation rules (depth per level, what each topic means to look for, how to apply it) live in the voice skill's "Topics of interest" section. The live data comes from the `mcp__braniac__learner_profile` tool, which reads `profile.json` on every call; the tour skill calls it on every tour, and relayed `[Braniac question from VS Code]` prompts carry the topics inline. A profile change applies from the next tour or question, with no reload.
- **Why not a system prompt or skill rewrite:** `cc-plugin-sec-default` bypasses user-tier `skill.prompt` hooks as well as `prompt.compose` (debug log: `braniac: skill.prompt bypassed by cc-plugin-sec-default`). Same rule as the voice: do not work around it.

## History

Every tour is kept. The Guide sidebar lists **Past sessions** for the open workspace (under the empty state, or collapsed below the step list during a tour), grouped by Claude session and newest first; the view title's history icon and the `Braniac: Past Tours in This Project` command show the same list as a quick pick. Clicking a tour replays it with its saved Q&A and a "Replay" badge. Sessions render as collapsible cards (title clamped to two lines, last activity, tour count) with one row per tour (play icon, title, time, step and question counts); icons are inline SVG (`ICON_PATHS` in `sidebar.ts`) because the webview has no codicon font. Session titles are the first prompt with wrapper tags such as `<pasted_content id="…">` stripped (`cleanTitle` in `history.ts`, and `WRAPPER_TAG` in the plugin for new sessions); a title that is only tags falls back to the latest tour's title.

- **Split by cwd** (0.17.7+): a Claude session can `cd` between repos, so history groups tours by **session and cwd** (`tour.cwd`, falling back to `session.json`'s `cwd`). Each group is its own card (`HistorySession.key` = `sessionId:cwd`), labelled with its folder relative to the workspace folder (prefixed with the folder name in a multi-root workspace; last two path segments when outside the workspace, full path as tooltip). The cards share the session's title.
- **This project / All projects** toggle under the Past sessions heading (stored as `braniac.historyScope` in global state, default This project). This project shows only cards whose cwd is a workspace folder or inside one (`isInProject`); tours whose files merely live in the workspace no longer pull in a session run elsewhere. All projects shows every card. When this project has none, the empty state says how many are under All projects. The filter is `historyView()` in `guideHtml.ts`; `TourHistory` always loads every session. The `Braniac: Past Tours in This Project` quick pick lists This project cards only, with the folder in each separator.
- Choice made without asking: "this project" includes cwds *below* a workspace folder, so opening a parent folder (for example a multi-repo root) lists the sessions of every repo inside it, each labelled by subfolder. Exact-match only would be a one-line change in `history.ts` (`isInWorkspace(cwd, true)` → compare with the workspace folders directly).
- Tours from before 0.10.0 have only `tour.json` (the latest per session, no `cwd`, no `session.json`); they are still listed (with no folder label), matched to the project by step files and titled after the tour.
- The extension refreshes the list when any `tour.json` changes, when the sidebar is shown, after saving Q&A, and on the refresh button. Parsed tours are cached by mtime.
- Asking during a replay sends the question to the tour's original Claude session; if that session is closed, the question waits ("Still waiting").
- Nothing is ever deleted; `~/.braniac/sessions` grows by one small JSON file per tour.

## The Claude Code plugin

**Hooks** (`hooks/register.ts`):

| Hook | Does |
|---|---|
| `tool.run` on `Edit`, `Write` | Records the file in `changedFiles` when the call succeeds. Nothing else. |
| `turn.start` (main loop) | Starts, without waiting, a snapshot of every watched repository: `git --no-optional-locks status --porcelain=v1 -z --untracked-files=all`, then `git hash-object --stdin-paths` on the dirty, non-deleted files (at most 2000 per repository, 10 s timeout per git call). |
| `turn.complete` | Main loop only: compares the turn-start snapshot with a fresh one and adds changed files to `changedFiles` (any end reason, so an interrupted turn's changes carry over), then, when the turn ended with `answer`, starts the auto tour (presence check, toast on skip, `$.command.run` via `$.clock.after(300)` so it runs outside the hook frame). |
| `session.start` | Registers the five tools; starts the 1 s question poll; on the first session, until an editor is saved, suggests `/braniac:setup` in the prompt box and toasts the offer once. |
| `tool.run` on each Braniac tool | Serves `start_tour`, `say`, `tour_position`, `learner_profile` and `setup`. |

**Tools the model calls** (`isDeferred: false`, so always in the tool list):

- `mcp__braniac__start_tour`: validates and writes `tour.json`, then reports whether a player (VS Code or IntelliJ IDEA) picked it up.
- `mcp__braniac__say`: writes `answer.json`; defaults its anchor to the user's current step.
- `mcp__braniac__tour_position`: returns where the user is, for terminal questions about "this line".
- `mcp__braniac__learner_profile`: returns the level, topics of interest and own-words goal or a mid-level default when none is set.
- `mcp__braniac__setup`: saves the editor the user picked (`vscode`, `intellij`, `cli` or `other` in `$.store` under `braniac:editor`) and returns that editor's install and first-tour steps; without an argument it reads the saved choice. `startAutoTour` and `start_tour` use the saved choice to name the right player in their skip/instruction messages.

**Skills:**

- `/braniac:setup [vscode|intellij|cli|other]`: first-run onboarding. Asks which editor or terminal the user works in with AskUserQuestion (unless the argument names one), saves it through `mcp__braniac__setup`, and shows the matching steps (VS Code Marketplace extension, JetBrains Marketplace plugin, CLI browser sidebar, or "tours need a player"). On the first session with no saved editor, `session.start` suggests `/braniac:setup` as the prompt's dim suggestion (Tab to take) and shows the offer as a toast; `braniac:setup-offered` in `$.store` makes that once per install.
- `/braniac:tour [files…] [range] [--lines] [--auto]`: file picker (AskUserQuestion for up to 4 files, numbered list above that), block-level steps by default, line-level with `--lines`, the `--auto` path for automatic tours.
- **Length limits** live in three places that must agree: the voice skill's "Fields and their limits" table, the tour skill, and the field descriptions in `register.ts` (`STEP_SCHEMA`, `start_tour`, `say`, `questionPrompt`). Since 0.13.0 a tour has three parts only: overview, steps (`what` ≤ 40 words, `explain` "Under the hood" = up to 3 teaching bullets of 30 words on the techniques the block uses, and an optional `note` ≤ 20 where opinions go) and glossary; about 8 steps at most. There is no overall verdict.
- **Complexity** (plugin 0.17.0+): algorithmic steps (loops over data, recursion, sorting, searching, data-structure choice, queries in a loop) get `complexity: { time, space, note }`: Big-O time and extra space, plus ≤ 25 words on what n is, what dominates and a cheaper alternative (N+1 counts round trips). Guidance is in the voice skill's "Complexity" section. The sidebar shows it as a purple "Complexity" callout with Time/Space chips after "Under the hood"; the editor hover shows a one-line summary.
- **Sections** (0.15.0+): `start_tour` takes `sections: [{ title, kind, summary?, steps }]` instead of a flat `steps` list; the hook flattens them into `steps` with a `section` index and stores `sections` alongside. A flat `steps` input is still accepted (no sections). The tour skill groups by the role the code plays (Data layer, API, Logic, UI, Types, Tests, Tooling, Config, Docs) and orders sections foundations-first. The extension derives contiguous runs with `sectionsOf()` in `tour.ts`; tours without sections render flat as before.
- `braniac:voice` (`user-invocable: false`): the teaching persona, opinion rules, glossary rules, Mermaid rules, and how the "What you've built / Why it's worth it / Under the hood / … / Food for thought" structure maps onto tour fields. The tour skill and every relayed question tell the model to load it.

**Why the voice is a skill and not a system prompt section:** the organisation's built-in `cc-plugin-sec-default` plugin runs in the prepend tier and bypasses user-tier `prompt.compose` hooks (the debug log says `prompt.compose bypassed by cc-plugin-sec-default`). That is managed policy; do not try to work around it.

**Option:** `autoTour` (boolean, default true), in `/config` or `pluginConfigs.braniac.options.autoTour` in Claude Code settings.

## The VS Code extension

- **Activity bar container** "Braniac" with one webview view, `braniac.guide` ("Guide"), `retainContextWhenHidden`.
- **Guide sidebar** (`sidebar.ts`): header with step counter and progress (split into one coloured segment per section; the tour title joins the counter from step 2), current step (step 1's card opens with the tour title, overview and an "In this tour" row of clickable section chips; each card shows its section tag, "2 of 3", and the section summary on the section's first step; then explanation, "Under the hood", "Note", highlighted code; legacy tours also show "Why it's worth it", "Why it is here", "My take", "Something worth learning" and "Watch out for this"), Back/Next/End (Next says "Next: Tests →" at a section boundary), Q&A thread, an Outline grouped by section (flat "All steps" for tours without sections). There is no Ask box in the sidebar (removed in 0.17.4 by request): questions go through `braniac.tour.ask` (CodeLens "Ask", Alt+/ during a tour, or the Command Palette), which opens an input box.
- **Questions vs updates**: an answer that arrives while a question is pending fills that exchange and stays under **Questions**. A `mcp__braniac__say` message with no question to attach to (Claude correcting a note, or answering something from the terminal) is an answer-only exchange and renders under **Updates from Claude**; those do not count in a past tour's question badge.
- **Markdown** is rendered through VS Code's built-in `markdown.api.render` command, with a plain-text fallback. Code colours come from mapping highlight.js classes to theme variables.
- **Mermaid** 11.17.2 is bundled (`npm run copy-mermaid` copies `node_modules/mermaid/dist/mermaid.min.js` to `media/`). Mermaid fences are split out on the extension side before Markdown rendering, drawn lazily in the webview with `securityLevel: 'strict'`, cached by source, and open full size in a `braniac.diagram` panel on click.
- **Licence notices**: the bundle carries Mermaid's ~110 dependencies (MIT, ISC, BSD-3-Clause, Apache-2.0, DOMPurify's MPL/Apache), whose notices must ship with it. `npm run notices` (`scripts/third-party-notices.mjs`, run by `vscode:prepublish`) walks Mermaid's production dependency tree and writes `ThirdPartyNotices.txt` (packaged into the `.vsix`) with each package's licence and NOTICE files. A package with no licence file gets standard MIT text from its package.json author only when it declares MIT; anything else fails the build, so a Mermaid upgrade that adds one is caught. Versions are the installed ones; the bundle may hold other semver-compatible versions (DOMPurify 3.4.12 in the bundle vs 3.5.0 installed).
- **Glossary tooltips**: the webview wraps the first occurrence of each glossary term per section (plurals included; never inside code, links, buttons, headings or diagrams) and shows a positioned tooltip on hover or focus. **SQL** gets built-in hover definitions from `src/sqlTerms.ts`: in SQL code blocks (`sql`, `postgresql`, `mysql`, `sqlite`, `tsql`, `plpgsql`…), in SQL-looking string/template literals inside other code blocks, and in inline code snippets that pass a SQL heuristic (a marker keyword such as `SELECT`/`WHERE`/`RETURNING`, an uppercase keyword, a bare SQL function call such as `now()`, or two SQL terms). Multi-word phrases such as `LEFT JOIN` or `ORDER BY` are matched across the highlighting spans that split them; comments and strings are left alone inside SQL code.
- **Editor**: yellow whole-line highlight with a left bar and ruler mark (`braniac.lineHighlightBackground` / `braniac.lineHighlightBorder`, themeable), an end-of-line hint with the section, CodeLens (section icon + name + Step n/m, Steps, Back, Next, Ask, End tour) and a hover with a link to the guide.
- **Commands**: `braniac.tour.next` (⌥]), `braniac.tour.prev` (⌥[), `braniac.tour.ask` (⌥/), `braniac.tour.guide` (⌥.), `braniac.tour.end`, `braniac.tour.menu`, `braniac.tour.jump` (quick pick of steps with a separator per section). Keybindings only apply while a tour is active (`braniac.tourActive`).
- **Webview security**: CSP `default-src 'none'`, scripts by nonce only, `localResourceRoots` limited to `media/`, and only next/prev/end are executable via webview messages.
- **Settings**: none. The topics of interest are stored in `~/.braniac/profile.json`, not in VS Code settings, so the plugin can read it.

## The IntelliJ IDEA plugin

The IntelliJ player lives in `intellij/` and is written in Kotlin against the IntelliJ Platform (2025.3+, JDK 17). It is a thin platform adapter around the shared Guide.

- **Shared renderer:** `npm run intellij:web` (`scripts/build-intellij.mjs`) bundles `shared/intellij/app.ts` with esbuild into `guide.js`; that entry re-exports the common `shared/browserApp.ts`. The bundle contains markdown-it, highlight.js and the shared `renderGuide()` from `shared/host.ts`. `shared/intellij/page.ts` writes `guide.html` from the existing `guidePageHtml()`, with `__BRANIAC_NONCE__`/`__BRANIAC_MERMAID__` placeholders and a small `acquireVsCodeApi` shim. The Gradle `buildWeb` task runs this before `processResources`.
- **Tool window:** `GuidePanel` loads the page in JCEF, replaces the nonce, extracts the assets from the plugin JAR to `PathManager.getSystemPath()/braniac/web`, registers a `JBCefJSQuery` for page → plugin messages and posts `braniacState` payloads back. The page protocol is the same `render`/`command`/`goto`/`replay`/`saveProfile`/… message shapes the VS Code webview uses.
- **State:** `BraniacService` polls `~/.braniac/sessions` every 750 ms, accepts tours younger than 10 minutes whose steps are under the project content roots, and relays answers newer than the service start. It writes the same `position.json`, `question.json`, `<tourId>.qa.json` and `windows/<id>.json` files as the extension.
- **Editor:** `TourController` opens the file, re-finds the step's first line within ±40, adds a `RangeHighlighter` (yellow background plus a left bar), a gutter bookmark with a click action and an end-of-line inlay naming the step. It also writes the position and exposes the next/prev/end/jump actions and Alt+`]`/`[`/`/`/`.` shortcuts.
- **Guide messages:** the JCEF page sends the same commands as the webview. `ready` triggers a state push. Profile saves write `~/.braniac/profile.json` with goal ids and labels, so the plugin's `learner_profile` tool reads identical data.
- **Theme:** `BraniacTheme` maps IntelliJ label/editor colours and fonts onto the `--vscode-*` variables the shared CSS expects; a `LafManagerListener` re-sends the state when the Look & Feel changes.
- **History and onboarding:** `HistoryStore` ports the session/cwd grouping from `src/history.ts`; `PropertiesComponent` stores the dismissed/offered flags and the project/all scope. `BraniacStartupActivity` offers the topics wizard once.
- **Diagrams:** clicking a Mermaid block posts `openDiagram`; `DiagramDialog` loads the same page and sends `braniacDiagram` to render it larger.
- **Verification:** `cd intellij && ./gradlew buildPlugin` compiles against IntelliJ IDEA 2025.3.1 and writes `build/distributions/braniac-intellij-0.1.0.zip` with `web/guide.html`, `web/guide.js`, `web/mermaid.min.js` and the patched `plugin.xml`. The shared page is also checked in headless Chrome by posting a real `braniacState` payload (tour, sections, complexity, glossary and Mermaid) and asserting the rendered cards.

## The CLI browser sidebar

The CLI player lives in `cli/` and is a small Node server with no runtime dependencies. It exists for people who run Claude Code in a terminal and do not want an editor open: a browser window sits beside the terminal and acts as the Guide sidebar.

```sh
npm install
npm run cli -- /path/to/project        # builds, starts the server and opens the browser
npm run cli -- --no-open --port 7000   # or leave the browser to the user
npm link ./cli                         # then: braniac-sidebar [folder...]
```

- **Build:** `npm run cli:build` runs the normal `tsc` (`cli/` is in `tsconfig.json`, so all pure modules are reused) and `scripts/build-cli.mjs`. The script bundles `shared/browserApp.ts` into `out/cli/client/guide.js` and copies `mermaid.min.js` there. `out/` is gitignored; `cli/bin/braniac.cjs` is the `braniac-sidebar` launcher and tells the user to build when `out/cli/main.js` is missing.
- **Server:** `cli/main.ts` parses folders (default: the current directory), `--port` (default: any free port), `--host` (default: 127.0.0.1), `--theme dark|light|auto` (default: dark, to match a terminal) and `--no-open`, then starts a plain `http` server. `/` serves the page, `/assets/guide.js` and `/assets/mermaid.min.js` are the only static files, `/events` is Server-Sent Events for state and diagrams, and `/message` accepts the same message shapes the VS Code webview and JCEF page send. The server binds to localhost, checks the `Origin` of POSTs, caps bodies at 1 MB and rejects unknown asset names. It opens the browser with `open`/`xdg-open`/`start`.
- **Page:** `shared/cli/page.ts` wraps the shared `guidePageHtml()` with `cspSource: 'self'`, adds `shared/cli/theme.ts` (the `--vscode-*` palette for dark, light and `prefers-color-scheme`, with dark as the default), a bottom Ask bar, a full-page diagram overlay, and a bridge. The bridge defines `acquireVsCodeApi` so the Guide client's `postMessage` calls become `fetch('/message')` POSTs, turns SSE messages into the `braniacState` window messages `browserApp.ts` already understands, and adds Alt+] / Alt+[ / Alt+/ shortcuts. `guide.js` is loaded before the inline Guide client script, so the `ready` message it sends is answered after both the renderer and the client are listening.
- **State:** `cli/player.ts` mirrors the editor players. It polls `~/.braniac/sessions` every 750 ms, accepts tours younger than 10 minutes whose steps are under the watched folders, re-finds each step's first line within ±40 using `cli/files.ts`, reads the displayed code from disk, writes `position.json`, `question.json`, `<tourId>.qa.json` and `windows/cli-<pid>-<rand>.json` (every 30 s), and picks up `answer.json` files newer than its own start. The Ask bar posts a normal question; answers appear under Questions, proactive `say` messages under Updates.
- **History, profile, plugin:** `cli/history.ts` is a Node port of the session/cwd grouping and question counts; `cli/profileStore.ts` validates through the shared `toProfile`; `cli/pluginStatus.ts` reads `$CLAUDE_CONFIG_DIR` and the same settings layers as `src/claudePlugin.ts`, so the plugin-off cover and missing-plugin warning also work in a browser. Onboarding and the This project / All projects toggle persist in `~/.braniac/cli.json`.
- **Reveal:** a browser cannot open a file or highlight lines. Clicking the step's file or a question anchor prints its absolute `file:line` (or `file:start-end`) to the terminal, which most terminals make clickable. The code block in the card is the visual anchor.
- **Verification:** `test/cliFiles.test.cjs`, `test/cliHistory.test.cjs` and `test/cliPage.test.cjs` cover line resolution, range extraction, history grouping, the page bridge order and the SSE/Ask wiring. The browser page was checked in headless Chrome against a fixture session: onboarding, tour rendering, Next, Ask, answer, replay and theme.

## Build, install and release

```sh
cd ~/Projects/braniac
npm install

# Extension: package (runs copy-mermaid + notices + compile via vscode:prepublish) and install
npx @vscode/vsce@3.9.2 package -o braniac-<version>.vsix
code --install-extension braniac-<version>.vsix --force
# then in VS Code: Developer: Reload Window   (installing over a running extension does nothing until a reload)

# IntelliJ IDEA plugin: build the shared web assets, then the plugin zip
cd intellij
./gradlew buildPlugin     # writes build/distributions/braniac-intellij-0.1.0.zip
# install with Settings > Plugins > gear > Install Plugin from Disk, then restart

# CLI browser sidebar: compile the server, bundle the page assets, then run it
npm run cli:build
node cli/bin/braniac.cjs ~/Projects/my-app

# Plugin: validate, then refresh the installed copy. Claude Code runs a COPY in
# ~/.claude/plugins/cache/braniac/braniac/<version>/, not claude-plugin/braniac/,
# so editing the repo does nothing until the version is bumped and updated:
claude plugin validate claude-plugin/braniac
claude plugin marketplace update braniac
claude plugin update braniac@braniac
ls ~/.claude/plugins/cache/braniac/braniac/   # the new version must be listed
# then in each Claude Code session: /reload-plugins (or start a new session)

# First-time plugin install on a new machine
claude plugin marketplace add ~/Projects/braniac
claude plugin install braniac@braniac --scope user
```

Bump `version` in `package.json` and `claude-plugin/braniac/.claude-plugin/plugin.json` with each change. For quick extension iteration, open the repo in VS Code and press F5 (Extension Development Host). For CLI iteration, `npm run cli:build` then `node cli/bin/braniac.cjs <folder>`.

## Storybook

`npm run storybook` (port 6006) or `npm run build-storybook` (to `storybook-static/`, gitignored). Stories render the **real** Guide page: `stories/support/frame.ts` builds `guidePageHtml` into an `iframe srcdoc` with the VS Code theme variables, a fake `acquireVsCodeApi` that forwards messages to the Storybook Actions panel, and `renderState` output posted in as VS Code would. That is why the rendering lives in pure modules (`guideHtml.ts`, `model.ts`, `topics.ts`): they must not import `vscode` or Node built-ins, or Vite cannot bundle them. `sidebar.ts` passes VS Code's `markdown.api.render`; stories pass markdown-it + highlight.js (`stories/support/markdown.ts`).

- **Stories**: Guide/Tour (first step with overview and diagram, Under the hood and a note, Complexity, Next section, Questions and answers, Replay), Guide/Onboarding (plugin step as missing, off and on, the three wizard steps, driven by `play` functions, and editing), Guide/Home (topics and past sessions; all projects; nothing in this project; plugin turned off; plugin not installed; first run), Guide/Diagram panel. Tour stories are clickable (Next/Back/outline); onboarding Save and Skip switch to Home.
- **Themes**: the toolbar switches Dark 2026 / Light 2026. `stories/support/themes.ts` was generated from VS Code 1.144's `theme-defaults/themes/2026-*.json`, with VS Code's built-in defaults for the few keys those files lack. Regenerate it the same way if the default theme changes.
- **Type-check**: `npm run typecheck:stories` (`tsconfig.stories.json`, which includes the pure modules).
- **Fixture**: `fixtures/demo/uploads-service/` is the checked-in sample workspace; `fixtures/demo/tour.json` uses paths relative to it, and line numbers must match those files.

## Store screenshots

`npm run screenshots` runs all three; each also runs alone:

| Script | Output | How |
|---|---|---|
| `screenshots:stories` | `store/stories/<story>--dark/light.png` | Builds Storybook, serves it locally, captures each story's iframe at 2x with system Chrome (`channel: 'chrome'`, no browser download). Fails on failed requests or console errors. |
| `screenshots:vscode` | `store/vscode/vscode-<scenario>.png`, 2880×1800 | Packages the `.vsix`, installs it into a throwaway extensions dir, and drives real VS Code (`/Applications/Visual Studio Code.app`, override with `VSCODE_APP`) through Playwright's `_electron` with a throwaway HOME, user-data dir and a copy of the demo workspace named `uploads-service`. Scenarios: tour-overview, tour-under-the-hood, tour-complexity, tour-light, onboarding, home. Pass a comma list as the second argument to run some. Windows open on screen while it runs. |
| `screenshots:claude` | `store/claude/braniac-<shot>-1280x800.png`, `icon-1024.png` | Downscales five VS Code shots with `sips` (macOS) and renders `media/icon.svg` to a 1024 px transparent PNG for the plugin directory. |

The real-app capture never touches `~/.braniac` or your VS Code profile. It installs the packaged build (not `--extensionDevelopmentPath`) so the title bar does not say "Extension Development Host".

## Testing

`npm test` compiles and runs the `node:test` unit tests in `test/*.test.cjs` for the pure modules (`tourExchanges`, `topics`, `renderState`), the host payload builder (`host`), the IntelliJ and CLI page templates, and the CLI's line resolution and history grouping.

`npm run test:e2e` runs the Playwright end-to-end suite in `e2e/` against a real VS Code window (`_electron`, the extension loaded with `--extensionDevelopmentPath`) and a copy of the `fixtures/demo/uploads-service/` sample. Each test gets a throwaway `HOME`, `~/.braniac`, `~/.claude`, user-data dir and extensions dir, so it never touches the real ones. Categories: `onboarding/` (first run, plugin step, save/skip/edit), `annotation/` (tour pickup, sections, rendering, Mermaid, glossary/SQL, legacy tours, line resolution, CodeLens/hover/highlight), `questions/` (Ask, pending/answered question, Updates from Claude, saved Q&A), `history/` (project/all, cwd split, replay, quick pick), `plugin/` (missing/enabled/disabled, badge, cover), `bridge/` (presence, stale and foreign tours), `home/` (empty state, topics card). The plugin half is simulated by writing the same `~/.braniac` files `register.ts` writes; see `e2e/README.md`.

`.github/workflows/checks.yml` runs the checks on every push and pull request with pinned versions: unit tests, Storybook typecheck and build, an `npm run intellij:web` bundle check, a licence-notice drift check, `.vsix` packaging, `claude plugin validate` and `claude plugin test`, and the e2e suite on macOS against a pinned VS Code build (1.144.1).

What else was used during development:

- **Plugin**: `claude plugin validate claude-plugin/braniac` (also type-checks the module), and headless sessions such as `claude -p --model haiku --allowedTools "Read,Edit" -- "…"` to confirm hooks fire (for example, that an edit lands in `changedFiles` and writes no live notice).
- **Sidebar**: Storybook renders the real Guide page in every main state, and `screenshots:stories` fails on console errors, which makes it a smoke test. The unit tests cover the Questions/Updates split and the exchange state machine.
- **IntelliJ**: `npm run intellij:web` then `cd intellij && ./gradlew buildPlugin` (JDK 17; verified against IntelliJ IDEA 2025.3.1). The generated Guide page is loaded in headless Chrome with a real `braniacState` payload to check the cards, sections, glossary and Mermaid.
- **CLI:** `npm run cli:build`, then the server against a throwaway `BRANIAC_HOME` and a real Chrome through Playwright: onboarding, tour rendering, Next, Ask (writes `question.json`), a simulated `answer.json`, replay with saved Q&A, and the history/This project views.

**Verified:** plugin hooks and tools in headless sessions; turn-complete hook runs and is not bypassed by policy; voice skill loads; sidebar HTML, Mermaid and tooltips in headless Chrome; presence heartbeat after a window reload; the IntelliJ plugin compiles, packages and contains the shared web assets; the same Guide page renders a real tour payload in headless Chrome; the CLI builds, serves the page, picks up a tour, navigates, asks, receives an answer, replays and saves topics in headless Chrome.

**Not yet verified:** an automatic tour firing end to end after a real Claude turn in any player. The e2e suite covers the extension's whole side by writing the bridge files directly, and covers stale/foreign tours, but it does not run a model; the CLI was exercised against the same bridge files, not a live Claude session.

**Not yet verified inside IntelliJ:** the plugin has not been driven in a running IDE here, so the tool window, editor highlight and JCEF bridge are compile- and package-checked, and the page is separately browser-checked, but not exercised end to end in an IDE.

## Known limitations and gotchas

- **Changes outside Edit/Write are found by snapshot, only in git repositories.** At turn end the plugin snapshots again and adds every file whose content hash changed or newly appeared (`braniac: files changed this turn outside Edit/Write: …` in the debug log). Files outside a watched git repository, deleted files, and files that end the turn clean (for example reverted with `git checkout`) are not toured. Edits the user makes by hand in VS Code during a turn are picked up too. A repository whose status or hashing fails or times out is skipped for that turn. Snapshots cost roughly 10 ms at turn start (background) and 100–200 ms at turn end across about a dozen repositories.
- **Every automatic tour is a real Claude turn** and costs tokens. A "Tour these changes" button would be the cheaper alternative.
- **The plugin runs from the cache, not the repo.** An install from this directory marketplace copies the plugin to `~/.claude/plugins/cache/braniac/braniac/<version>/`. Until 0.10.0 sessions were running an old 0.2.0 copy with no auto-tour hook, which is why automatic tours never fired.
- **Reloads are mandatory.** VS Code keeps running the old extension code after `code --install-extension` until **Developer: Reload Window**; Claude sessions keep old plugin code until `/reload-plugins`. Most "it doesn't work" reports so far were this.
- **Relayed questions wait for an idle session.** The sidebar shows "Still waiting" after 2 minutes.
- **Paths assume POSIX** (`$HOME/.braniac`, `/` separators in the plugin). Windows has only partial handling (`USERPROFILE`, drive letters).
- **Bundle size:** the `.vsix` is about 1 MB because of Mermaid (3.4 MB unpacked).
- **Dependency advisory:** one low-severity KaTeX advisory remains in Mermaid 11.17.2; the fix is Mermaid 12 (major).
- **Line resolution** re-finds a step's first line within ±40 lines using its exact text; larger drift points at the original line.
- **Multiple players** with the same folder will all play a tour, including the CLI sidebar.
- **The CLI player reads code from disk, not from an editor buffer.** Unsaved edits are not reflected, and a step's file is not opened or highlighted; clicking the file prints `file:line` in the terminal instead. It also needs a local Node install and a one-time `npm run cli:build`.
- **The CLI server is local-only by default** (127.0.0.1, a random free port, Origin-checked POSTs). Binding `--host 0.0.0.0` exposes the Guide and its Ask box to the network; there is no authentication token.
- **Naming:** the user chose "Braniac" (not "Brainiac"). Internal ids use `braniac` throughout.

## History, briefly

The project started as "Flying Hero", an animated caped sprite that flew around the editor, then grew line-by-line tours with an overlay bubble. The hero was removed, the overlay replaced by the Guide sidebar (the CSS bubble could not show formatting, scroll or code, and was clipped in narrow editors), and everything was renamed to Braniac (folder moved from `~/Projects/flying-hero`). Later additions: block-level steps with a file picker, the automatic post-turn tour, the teaching voice, opinions, Mermaid diagrams and glossary tooltips; live edit-following was removed in 0.9.0.

## Ideas for next steps

- Turn the stories into tests (Storybook's Vitest addon or `play` assertions), plus unit tests for `toSteps`, `toGlossary` and line resolution.
- Publish listings: the Marketplace and Claude plugin directory both read `README.md`; add listing screenshots from `store/` and put `store/claude/icon-1024.png` at `claude-plugin/braniac/.claude-plugin/icon.png`.
- Offer an opt-in "Tour these changes" button in the sidebar instead of always spending a turn.
- A built-in fallback glossary for common terms the model forgets to define.
- `git init`, a README, a LICENSE, and a decision on whether to share the plugin through the organisation's plugin library.
