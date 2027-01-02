<p align="center">
  <img src="media/icon.png" width="104" height="104" alt="Braniac logo: a brain wearing glasses with a code badge">
</p>

# Braniac

[![Checks](https://github.com/oliverkuchies/braniac/actions/workflows/checks.yml/badge.svg)](https://github.com/oliverkuchies/braniac/actions/workflows/checks.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js 26+](https://img.shields.io/badge/node-26%2B-5FA04E.svg)](https://nodejs.org)

[Website](https://getbraniac.com) · [Releases](https://github.com/oliverkuchies/braniac/releases) · [Issues](https://github.com/oliverkuchies/braniac/issues)

**AI writes the code. You learn to code.**

AI is writing more of the code you ship. That is a fast way to deliver, and an easy way to stop learning. Braniac turns each change your AI makes into a guided tour of the work: what changed, why it matters, the patterns behind it, and what you would write yourself next time.

<p align="center">
  <img src="media/screenshots/tour-overview.png" alt="A Braniac tour in VS Code: the changed code is highlighted in the editor while the Tours sidebar explains the step, shows a diagram and adds an Under the hood lesson." width="900">
</p>

Braniac runs after your AI finishes a turn that edits files. When a change is worth learning from, it builds a block-by-block tour in a background agent, so your active session keeps going, and plays it in your editor or in a browser window beside your terminal. Each block is highlighted, and a friendly senior-engineer voice explains it, with sections, diagrams, glossary tooltips, complexity notes, and an Ask Braniac bar that answers your questions in the background too.

Docs-only, formatting, generated-file and trivial changes are skipped with a one-line note, so the tours stay worth your time.

Everything is local, free and MIT licensed. Anonymous usage telemetry is opt-in and off by default.

## What you get

- **The tour.** Your change is split into the blocks that matter, ordered so each one builds on the last. Move through steps, replay the diff, and keep editing while a tour plays: the steps re-anchor to your new lines as you go.
- **Sections.** Types, data, API, logic, UI, tests and tooling are grouped by the role they play, foundations first.
- **Under the hood.** Short lessons on the techniques a block uses, plus the simpler path it did not take.
- **Complexity in plain English.** Algorithmic steps get Big-O time and extra space, what `n` is, what dominates, and a cheaper alternative when one exists.
- **A built-in glossary.** Terms are defined where they appear, and SQL keywords, functions and types get hover definitions too.
- **Ask Braniac.** Questions are answered in a background subagent, anchored to the code you are reading, and the answer lands right in the tour.
- **What to remember.** Each step ends with one to three short points worth keeping: the behaviour, the reason, or the failure mode.
- **An end-of-tour quiz.** Puzzles built from the tour along with a recall checked by your AI, and optional quick checks along the way.
- **Brain cells.** A private, local score for what you remember, with tiers, kept ratio, strongest topic and one-time badges.
- **Tour history.** Past sessions are grouped by project and session, with saved Q&A. Replay any of them later, intact.
- **Fits your level and topics.** Choose your experience level and the topics you want to learn, and every tour and answer adapts to match.
- **Two players, same tours.** Use the VS Code extension or the CLI browser sidebar, wherever you are working.

| Past tours in VS Code | The CLI sidebar |
|---|---|
| <img src="media/screenshots/guide-history.png" alt="Past tours in the VS Code sidebar, grouped by session with tour and question counts." width="320"> | <img src="media/screenshots/cli-sidebar.png" alt="A Braniac tour in the browser sidebar beside a terminal, with the same steps, questions and history." width="320"> |
| Sessions grouped by project, with saved Q&A and replay | The same tour beside your terminal, no editor needed |

## Install

You need [Claude Code](https://docs.anthropic.com/en/docs/claude-code) or [OpenCode](https://opencode.ai) plus one player: the VS Code extension or the CLI sidebar.

### 1. Install the Claude Code plugin

```sh
claude plugin marketplace add https://github.com/oliverkuchies/braniac
claude plugin install braniac@braniac --scope user
```

Start a new Claude Code session or run `/reload-plugins`. The first session offers to set up your editor and gives you the matching steps. Run `/braniac:setup` at any time to change your answer.

### Or install the OpenCode plugin

From a clone of this repository, add the plugin directory to `plugins` in `~/.config/opencode/opencode.jsonc` (use the path to this checkout, relative to the config file or absolute):

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["./path/to/braniac/opencode-plugin/braniac"]
}
```

Run `/reload` in OpenCode, or start a new session. The first session offers to set up your editor and gives you the matching steps. Run `/braniac-setup` at any time to change your answer and `/braniac-tour` for an explicit tour. Both plugins run the same shared engine from `shared/engine/` and write to the same `~/.braniac/` store.

### 2. Pick a player

#### VS Code

Install the extension from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=OliverKucharzewski.braniac):

```sh
code --install-extension OliverKucharzewski.braniac
```

Or search for **Braniac** in the Extensions view. You can also install a packaged build from [Releases](https://github.com/oliverkuchies/braniac/releases). The extension needs VS Code 1.90 or newer.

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

The CLI needs Node.js 26 or newer. It opens a dark window in your browser and prints its local address.

### 3. Ask for a change

Use Claude Code or OpenCode as usual. After a turn that edits files, the tour appears in the open player. In Claude Code you can also ask for one explicitly; in OpenCode use `/braniac-tour`:

```text
/braniac:tour
/braniac:tour src/server.ts
```

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers local setup, the checks to run and what a pull request should include.

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md). Report security issues privately as described in [SECURITY.md](SECURITY.md), not in a public issue.

## License

MIT. See [LICENSE](LICENSE). Mermaid and its dependencies are covered by their own licences in [ThirdPartyNotices.txt](ThirdPartyNotices.txt).
