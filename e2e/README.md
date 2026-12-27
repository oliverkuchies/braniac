# Braniac end-to-end tests

There are two Playwright suites:

- **Test server suite (`e2e/server/`)** drives the real CLI server and shared tour UI in a headless Chromium page. Each test spawns `out/cli/main.js` with an isolated `HOME`, `~/.braniac`, `~/.claude` and a copy of the checked-in sample workspace `fixtures/demo/uploads-service/`. It runs anywhere Node and Chromium run, including Ubuntu CI.
- **Extension smoke suite (`e2e/vscode/`)** drives the real VS Code extension through Electron (`_electron`). It is a small set of high-level checks that activation, onboarding, the tour webview, editor integration, commands and plugin status work together.

Nothing touches your real `~/.braniac`, Claude config or VS Code profile. The extension suite opens windows on screen while a run is in progress. The launcher passes `--use-mock-keychain`; with a temporary `HOME`, macOS otherwise cannot find the login keychain and shows **“A keychain cannot be found to store ‘Code Key’”** for every window; Electron's mock keychain avoids that system dialog.

## Running

```sh
npm run test:e2e:server
npm run test:e2e:vscode
```

`npm run test:e2e` runs both suites in order.

The server suite builds the CLI bundle (`npm run cli:build`) and needs Playwright's Chromium build:

```sh
npx playwright install chromium
```

The extension suite compiles the extension, copies Mermaid into `media/` and needs VS Code at `/Applications/Visual Studio Code.app`; override with `VSCODE_APP=/path/to/Visual Studio Code.app`. It is macOS-only.

In CI, `.github/workflows/checks.yml` runs the server suite on Ubuntu. The extension smoke suite runs locally on macOS; it is not in CI right now.

The extension suite runs serially (`workers: 1`) because each test owns a VS Code window. The server suite runs test files in parallel with isolated homes and ports.

On failure the harnesses attach a screenshot of the page or window to the test results.

## Server suite categories

All folders below live under `e2e/server/`.

| Folder | Covers |
|---|---|
| `onboarding/` | First-run wizard, plugin step (installed / missing), level and topic validation, Select all / Clear all, quiz options (on/off, 3 or 5 questions), goal preview, save to `profile.json`, Skip persistence across a server restart, Edit prefilled + Cancel, edit and save |
| `annotation/` | Tour pickup from `tour.json`, overview, sections, section progress and map, Mermaid diagram and full-size overlay, navigation by keyboard / section chips / buttons / outline, Finish, Under the hood, Note, Complexity, code block, glossary tooltips, SQL hover definitions, legacy flat tours, moved-line resolution, re-anchoring the playing tour when its code is edited (with the skeleton loader), queueing newer tours |
| `questions/` | Ask bar and `question.json` shape, pending state, `answer.json` filling a question, answer-only **Updates from Claude**, glossary merged from an answer, saved `.qa.json`, answers from other sessions and stale answers ignored, no-session warning; recall quiz and activity puzzles (order, fill the gap, what breaks, cost), draft retention across re-renders, back-to-step links revealing the source steps |
| `history/` | This project vs All projects, folder labels, cwds below a workspace folder, one card per cwd, empty-project hint, replay with Replay badge and saved Q&A, replay step navigation |
| `plugin/` | Plugin missing warning, install + enable clears it, turned-off cover replaces the guide and recovers live, project-scoped install, workspace `.claude/settings.local.json` layering |
| `bridge/` | Presence heartbeat shape and workspace folders, tours older than 10 minutes ignored then a fresh one played, tours whose files are outside the workspace ignored |
| `home/` | Empty state, brain cells card, empty history, history refresh button picking up a newly written tour |

## Extension smoke suite

`e2e/vscode/extension.spec.ts` covers first-run onboarding and the telemetry setting, tour pickup and editor annotation (tabs, CodeLens, hover, highlight, status bar), guide and quick-pick navigation, asking a question through the command, ending a tour, plugin status and its activity-bar badge, and replaying a past tour from the command palette.

## Support

- `support/fixtures.ts` holds the shared sample workspace, temp HOME/files helpers and tour/profile builders.
- `support/serverHarness.ts` starts the CLI server process, opens a Chromium page and captures server logs.
- `support/harness.ts` launches the VS Code window, command palette, quick pick, webview-frame lookup and `startTour`.

## What is simulated

The plugin half needs a real Claude Code session, which means credentials, tokens and a non-deterministic model. Both suites therefore simulate the plugin's side of the file bridge exactly as `register.ts` writes it: `sessions/<id>/tour.json`, `history/`, `question.json`, `answer.json`, `windows/*.json`. That exercises the player contracts and every host-side path, including the stale/foreign guards.

Not covered here, deliberately:

- A real Claude turn whose `turn.complete` fires the automatic tour (`startAutoTour`), and the plugin's tool handlers (`start_tour`, `say`, `tour_position`, `learner_profile`).
- The plugin's git snapshots and skill loading.

Those are verified separately with `claude plugin validate claude-plugin/braniac` and headless `claude -p` sessions.
