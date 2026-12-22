# Braniac end-to-end tests

Playwright Test drives the **real VS Code extension** through Electron (`_electron`). Every test launches a throwaway VS Code window with an isolated `HOME`, `~/.braniac`, `~/.claude`, user-data dir and extensions dir, against a copy of the checked-in sample workspace `fixtures/demo/uploads-service/`.

Nothing touches your real `~/.braniac`, Claude config or VS Code profile. Windows open on screen while a run is in progress.

The launcher passes `--use-mock-keychain`. With a temporary `HOME`, macOS otherwise cannot find the login keychain and shows **“A keychain cannot be found to store ‘Code Key’”** for every window; Electron's mock keychain avoids that system dialog.

## Running

```sh
npm run test:e2e
```

This compiles the extension, copies Mermaid into `media/` and runs the whole suite. VS Code must be installed at `/Applications/Visual Studio Code.app`; override with `VSCODE_APP=/path/to/Visual Studio Code.app`. No browser download is needed.

In CI, `.github/workflows/checks.yml` downloads the pinned VS Code build and runs this same command on macOS.

Tests run serially (`workers: 1`) because each one owns a VS Code window. A full run takes a few minutes; the first launch of a run is the slowest.

On failure the harness attaches a screenshot of the window to `test-results/`.

## Categories

| Folder | Covers |
|---|---|
| `onboarding/` | First-run offer and wizard, plugin step (installed / missing), level and topic validation, Select all / Clear all, quiz options (on/off, 3 or 5 questions), telemetry opt-in toggle and settings persistence, goal preview, save to `profile.json`, Skip persistence across reload, Edit prefilled + Cancel, edit and save |
| `annotation/` | Tour pickup from `tour.json`, overview, sections, section progress and map, Mermaid diagram and full-size panel, navigation by keyboard / section chips / buttons / outline, Finish, Under the hood, Note, Complexity, code block, glossary tooltips, SQL hover definitions, legacy flat tours, moved-line resolution, CodeLens (Next / Back / End tour), editor hover, whole-block highlight, jump quick pick, re-anchoring the playing tour when its code is edited (with the skeleton loader) |
| `questions/` | Ask command and input box, `question.json` shape, pending state, `answer.json` filling a question, answer-only **Updates from Claude**, glossary merged from an answer, saved `.qa.json`, answers from other sessions and stale answers ignored, no-session warning; recall quiz and activity puzzles (order, fill the gap, what breaks, cost), draft retention across re-renders, back-to-step links opening the source step (before and after an answer is locked) |
| `history/` | This project vs All projects, folder labels, cwds below a workspace folder, one card per cwd, empty-project hint, replay with Replay badge and saved Q&A, replay step navigation, Past Tours quick pick (project only, folder in the separator) |
| `plugin/` | Plugin missing warning and activity-bar badge, install + enable clears it, turned-off cover replaces the guide and recovers live, project-scoped install, workspace `.claude/settings.local.json` layering |
| `bridge/` | Presence heartbeat shape and workspace folders, tours older than 10 minutes ignored then a fresh one played, tours whose files are outside the workspace ignored |
| `home/` | "No tour running" empty state, topics card (level, chips, goal), empty history, history refresh button picking up a newly written tour |

`support/harness.ts` holds the shared fixtures: temp workspace copy, JSON bridge helpers, VS Code launch, command palette, quick pick, webview-frame lookup and `startTour`.

## What is simulated

The plugin half needs a real Claude Code session, which means credentials, tokens and a non-deterministic model. These tests therefore simulate the plugin's side of the file bridge exactly as `register.ts` writes it: `sessions/<id>/tour.json`, `history/`, `question.json`, `answer.json`, `windows/*.json`. That exercises the extension's contract and every extension-side path, including the stale/foreign guards.

Not covered here, deliberately:

- A real Claude turn whose `turn.complete` fires the automatic tour (`startAutoTour`), and the plugin's tool handlers (`start_tour`, `say`, `tour_position`, `learner_profile`).
- The plugin's git snapshots and skill loading.

Those are verified separately with `claude plugin validate claude-plugin/braniac` and headless `claude -p` sessions.
