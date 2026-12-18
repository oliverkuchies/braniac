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
- **`--auto`**: the Braniac plugin started this tour by itself in a background subagent, right after a Claude turn that edited the listed files. Your task gives that turn's request (`<developer-request>`) and Claude's final reply (`<claude-reply>`). Then:
  - **Decide first whether the change is worth a tour.** Read the uncommitted diff, the request and the reply. Tour when the change gives the developer something to learn: non-obvious code, a structural change (a new module, data model, API or dependency), or a change to behaviour or flow. Skip the tour when the change is only:
    - docs, prose or comments;
    - formatting, lint fixes or renames;
    - lockfiles, generated output or routine dependency bumps;
    - config or environment values;
    - tests with no production code;
    - a handful of lines that teach nothing on their own.
    For a mixed change, judge the code part: if that part is worth a tour, tour it and leave the rest out. On a skip, make your final reply one short line saying why (for example "No tour: documentation-only change.") and stop; do not call `start_tour`. The plugin shows that line as a notice, so do not write anything longer.
  - Skip step 3: tour exactly the listed files, nothing else.
  - Tour only what changed in those files in that turn. The request and reply say why the code changed, so explain the changes in that light. Use the uncommitted diff to find the lines.
  - If those files have no uncommitted changes left, make your final reply one short line saying there is nothing to tour, and stop.
  - Keep your final reply to one line (for example "Braniac tour of 3 changes is open in your editor."). The plugin shows it as a notice; do not repeat the explanations there.

## 2. Find the changed files

- With a range: `git diff --numstat $RANGE` and `git diff -U0 --no-color $RANGE`.
- Without: `git diff --numstat HEAD` and `git diff -U0 --no-color HEAD`, plus each untracked file from `git ls-files --others --exclude-standard` (all of its lines are new).

Leave out generated files, lockfiles, snapshots and binary files.

## 3. Let the user choose the files

Skip this step with `--auto`, when the arguments already named files, or when only one file changed. Otherwise read `references/choose-files.md` in this skill's directory and follow it before reading the files in depth.

## 4. Write the steps

Read each chosen file around its changes so the explanations are grounded in the actual code. The overview describes the system, not just the diff: when the change touches a flow you have not already worked in, read enough around it (the entry point, the callers, the README or docs) to say what that part of the app does and name its main pieces. With `--auto`, write from the diff, the request and the reply, and read more code only when a changed line cannot be explained without it.

Before writing any steps, load the `braniac:voice` skill with the Skill tool (unless it is already loaded in this conversation) and write every title, overview, explanation and answer in that voice. Then call `mcp__braniac__learner_profile` (every tour: the developer can change it at any time) and adapt the tour to their level and topics of interest as the voice skill's "Topics of interest" section says. The voice skill's "Fields and their limits" table sets what each field holds and its word limit; this section adds only how to cut the change into steps. **Keep everything short**: those limits are hard ceilings, and shorter is better.

**Default granularity: blocks.** One step per function, method, class, component, or cohesive group of top-level statements (an import group, a config object, a set of related constants) that was added or changed. Keep the tour small: merge minor related changes into one step, skip mechanical ones (renames, repeated conversions: tour one example and say how many more there are), and aim for at most 8 steps.

**Group the steps into sections by what the code does**, so the developer sees the shape of the change before the detail:

- A section is one role the code plays: `Data layer` (schema, repositories, queries, migrations), `API` (routes, controllers, contracts), `Logic` (services, domain rules), `UI` (components, pages, styles), `Types` (shared types and interfaces), `Tests`, `Tooling` (lint rules, build, scripts, CI), `Config` (env, settings, feature flags), `Docs`. Name it in 1–3 words; something more specific ("Drizzle adapter", "Lint rule") is fine when it reads better. Pick the matching `kind`.
- Group by role, not by file: one file can feed two sections, and a section can span several files.
- Order the sections so each builds on the last: foundations first (types, data), then logic and API, then UI, then tests, tooling and config. Order the steps inside a section the same way, top to bottom within a file.
- A change with one concern gets one section. Don't make a section for a single trivial step: fold it into the nearest one.
- `summary` (optional, at most 20 words): what this group changes as a whole, when the title alone doesn't say it. Put setup its steps share here so they need not repeat it. Don't repeat the overview.

- For a new block, cover the whole block: `line` is its first line (the signature), `endLine` its last.
- For a block that was only partly changed, cover the changed region inside it, title it with the block's name, and focus `what` on what changed and how it alters the block's behaviour.
- Skip changes that are only whitespace, formatting or comments, unless they are all the user chose.
- `title`, `what`, `explain`, `complexity` and `note`: as the voice skill's table and its "Locate each step", "Teach the code" and "Complexity" sections say. Most steps get no `note`.
- `remember`: write these before the recall questions, which test them. When the step uses a notable data structure such as a `Buffer`, `Map` or `Set`, make one point name it and what it replaces.

If a step would need a long explanation, a diff and a code block all at once, split it at the natural boundary into two steps. A step should read in about a minute; a smaller step is easier to acknowledge and to recall. Prefer two clear steps over one wall of detail.

**Line level, only when the user asked for detail** (section 1): one step per added line that does something, with consecutive lines that form one construct (a call split over lines, an object literal) grouped into one step using `endLine`. Leave out blank lines and lone brackets. `what` at most 20 words.

For every step:

- Text fields are Markdown with `inline code` for identifiers. Fence every code example with its language (sql, ts, bash…). A SQL fragment that reads better in a sentence starts its inline code with `sql:` (for example `sql:WHERE id = 1`); any other SQL fragment goes in a sql fence.

- `file`: absolute path. `line` and `endLine`: 1-based, as the file is on disk now. When the range does not end at the working tree, read the files to confirm the lines.
- `code`: the exact text of the step's first line, trimmed.

### Write the recall questions

After the steps, write questions that test whether the developer can recall the change without rereading it. The learner profile from `mcp__braniac__learner_profile` decides how many: the quiz length plus **one spare** — four by default, six when they chose the long quiz — and none when their quiz is off (leave `recall` out entirely). The player picks which questions to ask from how the developer got through the tour (the steps they asked about and the quick checks they answered on the way), so the spare is what lets it follow them. Spread the questions across different steps.

- One **what**: what the change does in a specific situation.
- One **why**: why it is shaped this way, or why the simpler alternative is not used.
- One **what if**: what breaks or changes if a key line is removed or altered.
- One **for you**, always: connect the change to one of their topics of interest or to their goal in their own words. With no profile, connect it to the most transferable idea in the change.
- One **which structure**, whenever a step relies on a notable data structure: a `Buffer`, `Map`, `Set`, typed array, stack, queue or stream. Ask which one the line uses and why it beats the obvious alternative (a string, a plain object, an array scan). Fold it into the **why** question for a short quiz; ask it separately for the long one.
- For the long quiz, add one more **what if**.

Ground each question in the actual code and in the step's `remember` points. The answer is 1–3 sentences and at most 50 words, and it names the specific behaviour or reason, not a restatement of the step. A hint points at the right area without giving the answer away. A concept is a 1–3 word label such as "exponential backoff" or "idempotency". Set `step` to the 0-based index of the step the question is about: the player offers each question as an optional quick check on that step and shows its code in the quiz. Add `why` when you can say in one sentence (at most 20 words) why the question matters to this developer, tied to their level, topics or goal; leave it out rather than write generic motivation. Free recall, never multiple choice.

### Write the quiz activities

Besides the recall questions, write 1–3 `activities` when the tour has material that suits a puzzle. The player substitutes them for recall questions one-for-one, so a three-question quiz still has three items and at least one stays free recall. Only these four kinds exist; do not invent others.

Write each activity **flat on the object** — `kind`, `explain`, `step`, `concept`, and the fields that kind needs. Do not nest them under `payload`. If you leave out `prompt`, the player uses a sensible default; `code` for `what-breaks` and `cost-check` defaults to the step's code.

- `order-flow` — a Mermaid flowchart, sequence or state diagram, or a multi-step flow. Give 2–8 short `nodes` in the correct order, the real `edges`, and `answer` as the node ids in order. Keep each label to a few words.
- `cloze` — a load-bearing line (a guard, join, transaction or retry condition). Put exactly one `___` in `code`; `answer` is the exact expression. Add 3–5 `options` drawn from the tour for new/junior readers, or leave them out for free text.
- `what-breaks` — remove or alter one line. `change` says what changed in one sentence; `answer` is the consequence, and `explain` is why it happens. The player sends the reader's answer to Claude, which judges it against both, so write them as the model answer and its reason. Free text; the reader can retry.
- `cost-check` — a step with `complexity`. `answer` is `"time O(n), space O(1)"` (or `{ time, space, n? }`); add `n` when the complexity note names it.

Example activities:

```json
{"kind":"cloze","step":2,"code":"const uncached = names.filter((name) => ___);","answer":"cached[name] === undefined","explain":"Only names the cache did not return go to SSM.","concept":"partial cache hit"}
{"kind":"what-breaks","step":1,"change":"Remove the `if (value !== null)` guard, so every result is cached.","answer":"An empty parameter is cached as null for 15 minutes, so a later value is missed.","explain":"The guard is what makes empty values get asked for again."}
{"kind":"cost-check","step":2,"answer":"time O(n), space O(n)","n":"the number of names passed in","explain":"One parallel cache lookup per name, plus at most one GetParameters round trip."}
```

Rules:

- Ground every answer in the tour. If the code, diagram or `complexity` does not establish it, skip the activity.
- One sentence of `explain`, saying why the answer is right, in the step's own words.
- Set `step` to the 0-based index it tests.
- A `concept` of 1–3 words helps the review chips.
- Options and distractors must come from the tour: real node names, real terms, or the alternatives the step already mentions. Never invent them.
- The puzzle must be answerable from what the tour showed. If it needs outside knowledge, drop it.

## 5. Play it

Check what is already playing before you write the tour: call `mcp__braniac__tour_position`. When it reports a tour, decide whether the code you are touring continues that tour — the same feature or fix being refined or extended — or is separate work:

- Pass `continues: true` when it continues the playing tour: the player replaces that tour in place instead of queueing a second one. This includes picking the same work back up after the user clears the session.
- Pass `continues: false` when it is a separate task: the new tour queues and plays after the current one.
- Leave it out when no tour is playing.

Judge from the work itself, not the file list alone: two unrelated fixes can touch the same file, and a follow-up can touch a new one.

Call `mcp__braniac__start_tour` with the `title`, `overview`, `sections`, `recall` (left out when their quiz is off), up to three `activities`, a `glossary` of the less common terms and internal names you used, and the `continues` value from above when there is one. Nothing else belongs to the tour. Pass the git range from section 1 as `range` (for example `main...HEAD`) when the user gave one; leave it out for uncommitted changes. The player uses it to show each step as a diff.

If the tool says no player window picked the tour up, pass on its instructions. Otherwise reply in one line: the tour is playing in the Braniac sidebar, with its sections (for example "Braniac tour is open in VS Code: Data layer (2), Tests (1), Tooling (1).").

## 6. Answer questions

When the user asks about a step of a playing tour, read `references/answering.md` in this skill's directory and follow it.
