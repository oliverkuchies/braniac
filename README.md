<p align="center">
  <img src="media/icon.png" width="104" height="104" alt="Braniac logo: a brain wearing glasses with a code badge">
</p>

# Braniac

[![Checks](https://github.com/oliverkuchies/braniac/actions/workflows/checks.yml/badge.svg)](https://github.com/oliverkuchies/braniac/actions/workflows/checks.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js 26+](https://img.shields.io/badge/node-26%2B-5FA04E.svg)](https://nodejs.org)

[Website](https://oliverkuchies.github.io/braniac) · [Releases](https://github.com/oliverkuchies/braniac/releases) · [Issues](https://github.com/oliverkuchies/braniac/issues)

**Claude writes the code. You learn to code.**

AI is writing more of the code you ship. That is a fast way to deliver, and an easy way to stop learning. Braniac turns each change Claude Code makes into a guided tour of the work: what changed, why it matters, the patterns behind it, and what you would write yourself next time.

<p align="center">
  <img src="site/src/assets/screenshots/tour-overview.png" alt="A Braniac tour in VS Code: the changed code is highlighted in the editor while the Tours sidebar explains the step, shows a diagram and adds an Under the hood lesson." width="900">
</p>

Braniac runs after Claude finishes a turn that edited files. It builds a block-by-block tour of those changes and plays it in your editor or in a browser window beside your terminal. Each block is highlighted, and the sidebar explains it in a friendly senior-engineer voice, with sections, diagrams, glossary tooltips, complexity notes, a full history, and an Ask button that sends questions back to Claude.

Everything is local, free and MIT licensed.

## What you get

- **A tour, not a diff.** The change is split into the blocks that matter, ordered so each one builds on the last. Back, Next and End keep your place, and clicking a step in the outline jumps straight to it.
- **Sections.** Types, data, API, logic, UI, tests and tooling are grouped by the role they play and ordered foundations first.
- **Under the hood.** Short lessons on the techniques a block uses, plus the simpler path it did not take.
- **Complexity, in plain English.** Algorithmic steps get Big-O time and extra space, what `n` is, what dominates, and a cheaper alternative when one exists. N+1 queries count round trips.
- **A glossary that does the work.** Terms are defined where they appear. SQL keywords, functions and types get built-in hover definitions too.
- **Ask Claude.** Questions are anchored to the code you are reading, and the answer lands in the tour. Claude can also send a correction as an update without a question.
- **Every tour kept.** Past sessions are grouped by project and Claude session, with tour counts and saved Q&A. Replay any of them later, intact.
- **Adapts to you.** Choose your experience level and the topics you want to learn. Tours and answers change depth accordingly, with no reload needed.
- **Two players, same tours.** Use the VS Code extension or the CLI browser sidebar. Both read the same files, so the tour appears wherever you are working.

| Past tours in VS Code | The CLI sidebar |
|---|---|
| <img src="site/src/assets/screenshots/guide-history.png" alt="Past tours in the VS Code sidebar, grouped by Claude session with tour and question counts." width="320"> | <img src="site/src/assets/screenshots/cli-sidebar.png" alt="A Braniac tour in the browser sidebar beside a terminal, with the same steps, questions and history." width="320"> |
| Sessions grouped by project, with saved Q&A and replay | The same tour beside your terminal, no editor needed |

## Install

You need [Claude Code](https://docs.anthropic.com/en/docs/claude-code) plus one player: the VS Code extension or the CLI sidebar.

### 1. Install the Claude Code plugin

```sh
claude plugin marketplace add https://github.com/oliverkuchies/braniac
claude plugin install braniac@braniac --scope user
```

Start a new Claude Code session or run `/reload-plugins`. The first session offers to set up your editor and gives you the matching steps. Run `/braniac:setup` at any time to change the answer.

### 2. Pick a player

#### VS Code

The Marketplace listing is not live yet. Package the extension from source for now:

```sh
git clone https://github.com/oliverkuchies/braniac.git
cd braniac
npm ci
npx @vscode/vsce@3.9.2 package -o braniac.vsix
code --install-extension braniac.vsix --force
```

Then run **Developer: Reload Window** in VS Code. The extension needs VS Code 1.90 or newer.

#### Terminal, no editor

The CLI is a local page that sits beside your terminal. Install it with the one-line installer:

```sh
curl -fsSL https://raw.githubusercontent.com/oliverkuchies/braniac/main/scripts/install.sh | bash
braniac /path/to/your/project
```

Or run it from a clone:

```sh
git clone https://github.com/oliverkuchies/braniac.git
cd braniac
npm install
npm run cli:build
npm link ./cli
braniac /path/to/your/project
```

The CLI needs Node.js 26 (current LTS) or newer. It opens a dark window in your browser and prints its local address. Keep it beside your terminal: tours appear automatically, with Back and Next, the Ask box, and `Alt+]` / `Alt+[` / `Alt+/`. Use `--no-open` to open the address yourself, `--theme light` or `--theme auto` to change the starting theme, and `--port` or `--host` to control the server.

Without a player open, Braniac skips the tour and shows a short message explaining how to install one.

### 3. Ask for a change

Use Claude Code as usual. After a turn that edits files, the tour appears in the open player, as long as `autoTour` is on and one of the changed files is inside that player's folder. You can also ask for one explicitly:

```text
/braniac:tour
/braniac:tour src/server.ts
```

## How it works

```mermaid
sequenceDiagram
    participant C as Claude Code
    participant P as Braniac plugin
    participant F as ~/.braniac
    participant V as VS Code or CLI
    C->>P: turn with file changes
    P->>F: writes the tour
    V->>F: polls for tours
    V->>V: highlights each block and explains it
    V->>F: writes a question
    P->>C: relays the question
    C->>P: answers with say
    P->>F: writes the answer
    V->>V: shows it in the tour
```

## Configuration

| Setting | Where | Default |
|---|---|---|
| Automatic tours | `/config` in Claude Code, or `pluginConfigs.braniac.options.autoTour` | on |
| Experience level and topics | Braniac sidebar, **Edit Topics of Interest** | none |
| CLI theme | `--theme dark`, `light` or `auto`, or the sun/moon button | dark |

Topics of interest are stored in `~/.braniac/profile.json`, not in VS Code settings, so the plugin can read them and adapt the next tour or answer. A chosen level or topic applies from the next tour, with no reload.

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers local setup, the checks to run and what a pull request should include.

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md). Report security issues privately as described in [SECURITY.md](SECURITY.md), not in a public issue.

## License

MIT. See [LICENSE](LICENSE). Mermaid and its dependencies are covered by their own licences in [ThirdPartyNotices.txt](ThirdPartyNotices.txt).
