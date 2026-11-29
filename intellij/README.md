# Braniac for IntelliJ IDEA

This is the IntelliJ IDEA player for Braniac tours. The Claude Code plugin in `../claude-plugin/braniac` writes tours and answers into `~/.braniac`; this plugin reads them, highlights the current block, and renders the same Guide as the VS Code extension.

The Guide HTML, CSS, client script, section model, topics, history formatting and Markdown rendering live in `../shared`. Both the VS Code extension and this plugin build from that shared layer, so a fix to a step card, tooltip or Mermaid diagram lands in both editors.

## Build

Requirements: JDK 17, Node 20+ and the repository root `node_modules` installed (`npm install`).

```sh
cd intellij
./gradlew buildPlugin
```

The `buildWeb` Gradle task runs `npm run intellij:web`, which bundles `shared/intellij/app.ts` with esbuild into `build/web/guide.js`, writes `guide.html` and copies Mermaid. The zip is written to `build/distributions/`.

Install it with **Settings → Plugins → ⚙ → Install Plugin from Disk…**, then restart the IDE.

For a development run, open `intellij/` in IntelliJ IDEA and use the Gradle `runIde` task. Build the web assets first (`npm run intellij:web`).

## What it does

- Polls `~/.braniac/sessions` every 750 ms for fresh tours and answers, exactly like the VS Code extension.
- Opens the step's file, highlights the block, and shows an end-of-line step hint with a gutter icon.
- Shows the Guide in a JCEF tool window: sections, overview, Mermaid, glossary, complexity, Q&A, history and topics onboarding.
- Writes `position.json`, `question.json`, `history/<tourId>.qa.json` and the presence heartbeat in `~/.braniac/windows`.
- Provides the next/previous/ask/end/jump actions and Alt+`]`, Alt+`[`, Alt+`/`, Alt+`.` shortcuts.
- Replays past tours and opens diagrams in a larger dialog.

The topic wizard writes `~/.braniac/profile.json` with goal ids and labels, so the plugin's `learner_profile` tool sees the same topics as the VS Code extension.

## Limitations

- The IntelliJ player needs the Claude Code plugin for tours; it cannot write tours itself.
- JCEF must be available in the running IDE. Without it, the tool window shows a short fallback message.
- The VS Code extension and the IntelliJ plugin can both be open for the same project; both will play a fresh tour.
