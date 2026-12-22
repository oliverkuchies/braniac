# Changelog

## 0.2.0 - 2026-12-19

### Minor Changes

- c101fb8: Features:
  - Utilise subagents instead of running in the main Claude thread.
  
  Bugs:
  - Resolve issue where worktrees are missed due to complicated nesting.
  
  Improvements:
  - Pipeline improvements for release, changesets etc.

## 0.1.0 - 2026-12-02

First public release.

### Added

- Guided tours of the changes Claude Code makes, split into sections and played block by block in VS Code or a browser sidebar, with each step's added and removed lines shown as a diff.
- Plain-English explanations, Under the hood lessons, Mermaid diagrams, glossary tooltips and Big-O complexity notes.
- Ask Braniac bar in the VS Code sidebar and the CLI, with answers anchored to the code you are reading.
- A short What to remember list on every step, with a Got it / Not yet self-check that is reflected in the outline and prioritised in the quiz.
- End-of-tour recall with three free-recall questions, model answers and a self-rating.
- Spaced review that brings past concepts back after 1, 3, 7, 21 or 60 days depending on the rating.
- Tour history grouped by project and Claude session, with saved questions and answers that can be replayed.
- Personal profile with an experience level and topics of interest that adapt the next tour and answer.
- VS Code extension, CLI browser sidebar and Claude Code plugin, all reading the same local tour files.
- Opt-in anonymous telemetry, off by default.
