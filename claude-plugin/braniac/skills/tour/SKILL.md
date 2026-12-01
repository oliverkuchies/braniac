---
name: tour
description: Give the user a guided tour of changed code in the Braniac player (VS Code or the CLI browser sidebar), block by block, with each function or block highlighted in the editor and explained in the Braniac sidebar. The user picks which files to tour. Use when the user asks for a code tour, a walkthrough of their changes, or an explanation of the diff in their editor.
argument-hint: "[files...] [git range, e.g. main...HEAD] [--lines for line-by-line detail]"
---

# Code tour

Build a guided tour of the changed code and play it in the Braniac player (VS Code or the CLI browser sidebar) with `mcp__braniac__start_tour`.

## 1. Read the arguments

`$ARGUMENTS` may hold any mix of:

- **File paths or globs**: tour only these files.
- **A git range** (contains `..`, or names a branch, tag or commit): diff against it. Without one, use the uncommitted changes.
- **Detail**: `--lines`, or words like "line by line", "every line", "detailed". This switches to line-level steps (section 4). Also switch when the user asks for that detail at any point in the conversation.
- **`--auto`**: the Braniac plugin started this tour by itself, right after a turn in which you edited the listed files. Then:
  - Skip step 3: tour exactly the listed files, nothing else.
  - Tour only what changed in those files during this conversation's latest work. You know why you made the changes, so explain them in that light. Use the uncommitted diff to find the lines.
  - If those files have no uncommitted changes left, reply with one short line saying there is nothing to tour, and stop.
  - Keep the terminal reply to one line (for example "Braniac tour of 3 changes is open in your editor."). Do not repeat the explanations there.

## 2. Find the changed files

- With a range: `git diff --numstat $RANGE` and `git diff -U0 --no-color $RANGE`.
- Without: `git diff --numstat HEAD` and `git diff -U0 --no-color HEAD`, plus each untracked file from `git ls-files --others --exclude-standard` (all of its lines are new).

Leave out generated files, lockfiles, snapshots and binary files.

## 3. Let the user choose the files

Skip this step when the arguments already named files, or only one file changed.

Otherwise ask which files to tour before reading them in depth:

- **Up to 4 files**: use AskUserQuestion with `multiSelect: true`, one option per file. The label is the path relative to the repository root; the description is the change size (`+42 −3`). The user can pick several, or type paths under Other.
- **More than 4 files**: list them in a numbered table (path, `+added −removed`), grouped by directory, and ask the user to reply with numbers, paths, a directory, or "all". Wait for the answer.

Tour only the files they chose. The tour is grouped by what the code does (section 4), not by the order the files were picked.

## 4. Write the steps

Read each chosen file around its changes so the explanations are grounded in the actual code.

Before writing any steps, load the `braniac:voice` skill with the Skill tool (unless it is already loaded in this conversation) and write every title, overview, explanation and answer in that voice. Then call `mcp__braniac__learner_profile` (every tour: the developer can change it at any time) and adapt the tour to their level and topics of interest as the voice skill's "Topics of interest" section says. **Keep everything short**: the voice skill's word limits are hard ceilings, and shorter is better.

**Default granularity: blocks.** One step per function, method, class, component, or cohesive group of top-level statements (an import group, a config object, a set of related constants) that was added or changed. Keep the tour small: merge minor related changes into one step, skip mechanical ones (renames, repeated conversions: tour one example and say how many more there are), and aim for at most 8 steps.

**Group the steps into sections by what the code does**, so the developer sees the shape of the change before the detail:

- A section is one role the code plays: `Data layer` (schema, repositories, queries, migrations), `API` (routes, controllers, contracts), `Logic` (services, domain rules), `UI` (components, pages, styles), `Types` (shared types and interfaces), `Tests`, `Tooling` (lint rules, build, scripts, CI), `Config` (env, settings, feature flags), `Docs`. Name it in 1–3 words; something more specific ("Drizzle adapter", "Lint rule") is fine when it reads better. Pick the matching `kind`.
- Group by role, not by file: one file can feed two sections, and a section can span several files.
- Order the sections so each builds on the last: foundations first (types, data), then logic and API, then UI, then tests, tooling and config. Order the steps inside a section the same way, top to bottom within a file.
- A change with one concern gets one section. Don't make a section for a single trivial step: fold it into the nearest one.
- `summary` (optional, at most 20 words): what this group changes as a whole, when the title alone doesn't say it. Don't repeat the overview.

- For a new block, cover the whole block: `line` is its first line (the signature), `endLine` its last.
- For a block that was only partly changed, cover the changed region inside it, title it with the block's name, and focus `what` on what changed and how it alters the block's behaviour.
- Skip changes that are only whitespace, formatting or comments, unless they are all the user chose.
- `what`: the block's purpose and the one line that matters. At most 40 words. Don't walk through the code line by line; the sidebar shows it.
- `title`: at most 5 words, naming the function or area (for example "retryUpload gives up").
- `explain` ("Under the hood"): teach the techniques the block relies on (generics, type constraints, indexed access types, framework APIs, patterns): what each piece of syntax does here and why it beats the simpler alternative. Up to 3 bullets of 30 words, plus an optional 1–3 line fenced snippet of the alternative, labelled with its language (sql, ts, bash…). Follow the voice skill's "Teach the code" section. Leave it out only when the block uses nothing beyond basics.
- `complexity` (optional, algorithmic code only): Big-O `time` and `space`, and a `note` of at most 25 words saying what n is, which line dominates, and any cheaper alternative. Follow the voice skill's "Complexity" section.
- `note` (optional, at most 20 words): the one thing about this block worth acting on or knowing (a risk, a better alternative, a non-obvious reason). Most steps get none.

**Line level, only when the user asked for detail** (section 1): one step per added line that does something, with consecutive lines that form one construct (a call split over lines, an object literal) grouped into one step using `endLine`. Leave out blank lines and lone brackets. `what` at most 20 words.

For every step:

- `what`, `explain` and `note` are Markdown: `inline code` for identifiers. Fence every code example with its language (sql, ts, bash…) so it is highlighted. A SQL fragment that reads better in a sentence uses the inline marker: start the inline code with `sql:`, for example `sql:WHERE id = 1`; the marker is stripped and the keywords get definitions. Otherwise a fragment (a WHERE clause, a join, a single call) is still an example and goes in a sql fence. `what` and `note` are one short paragraph or up to three bullets with no code blocks (the sidebar already shows the step's code); `explain` is bullets and may hold one short fenced snippet.
- A small Mermaid diagram (```mermaid) only when it replaces a paragraph, at most one per tour, usually in the overview.

- `file`: absolute path. `line` and `endLine`: 1-based, as the file is on disk now. When the range does not end at the working tree, read the files to confirm the lines.
- `code`: the exact text of the step's first line, trimmed.
## 5. Play it

Call `mcp__braniac__start_tour` with a `title` (at most 6 words), an `overview` ("What you've built": 1–2 sentences, at most 35 words), the `sections` (each with its `title`, `kind`, optional `summary` and `steps`), and a `glossary` of the less common terms you used (definitions of at most 15 words). Nothing else: a tour has exactly these parts.

If the tool says no player window picked the tour up, pass on its instructions. Otherwise reply in one line: the tour is playing in the Braniac sidebar, with its sections (for example "Braniac tour is open in VS Code: Data layer (2), Tests (1), Tooling (1).").

## 6. Answer questions

Questions reach you two ways:

- A prompt that starts with `[Braniac question from VS Code]`. It carries the file, the line range, the code, and the step the user is on.
- A question typed in this terminal about "this function", "this block" or "this line". Call `mcp__braniac__tour_position` to find out where they are.

Load the `braniac:voice` skill first if it is not loaded yet. Answer in one line in the terminal, then call `mcp__braniac__say` (with a `glossary` for any new terms it uses) with a Markdown answer of at most 40 words, anchored at the most relevant file and line range, so it shows in the sidebar and the code is highlighted. Answer the question and stop. Keep answers grounded in the actual code: read it when unsure.

If the user asks to go deeper on a step, build a line-level tour of just that block and play it with `mcp__braniac__start_tour`.
