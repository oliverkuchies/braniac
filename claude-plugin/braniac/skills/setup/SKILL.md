---
name: setup
description: Set up Braniac for the editor or terminal the user works in. Ask whether they use VS Code, IntelliJ IDEA, the Claude Code CLI or another editor, save the choice, and show the matching install and first-tour steps. Use when the user runs /braniac:setup, asks where Braniac tours appear, or needs help installing a Braniac player.
argument-hint: "[vscode|intellij|cli|other]"
---

# Set up Braniac

Braniac has two halves: this Claude Code plugin writes each tour, and a player shows it: the Braniac extension for VS Code, the Braniac plugin for IntelliJ IDEA, or the Braniac browser sidebar beside the Claude Code CLI. This command finds the user's environment and gives the steps for it.

## 1. Find the editor

- If `$ARGUMENTS` names `vscode`, `intellij`, `cli` or `other` (or clearly names VS Code, IntelliJ IDEA, the terminal / Claude Code CLI, or neither), use that and skip the question.
- Otherwise call AskUserQuestion once:

Question: "Which editor or terminal do you use?"
Header: "Editor"
Options:

- "VS Code" — "The Braniac extension plays tours in the Guide sidebar."
- "IntelliJ IDEA" — "The Braniac plugin plays tours in a Tool Window."
- "Claude Code CLI" — "A browser sidebar sits beside your terminal and follows the tour."
- "Another editor" — "Braniac needs a player to show tours."

The user may pick Other; treat any other answer as `other`.

## 2. Save it and read the steps

Call `mcp__braniac__setup` with `{ "editor": "vscode" | "intellij" | "cli" | "other" }`. It saves the choice and returns the setup steps for that editor. If it returns `deny`, say so in one line and stop.

## 3. Show the steps

Relay the steps the tool returned in a short numbered list. Do not invent install steps or change files. End with one line: "Run `/braniac:tour` after your next code change to see a tour." If the user picked `other`, say plainly that tours need a player, and let the steps name which one to install.

Change the saved choice later by running `/braniac:setup` again.
