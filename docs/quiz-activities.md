# Quiz activities: more than free recall

Braniac's quiz currently ends every tour with three or five free-recall questions. Free recall is the right backbone — it is the hardest and most effective way to check understanding — but it is the same shape every time, regardless of what the tour contained. A tour built around a sequence diagram and a tour built around a one-line config change end the same way.

This document proposes a small set of **activities chosen from what the reader actually read**: a diagram becomes a puzzle, a guard clause becomes a fill-the-gap, an API route becomes a contract to rebuild. Free recall stays, but it stops being the only option.

The goal is not gamification. It is to make the quiz test the *shape* of the knowledge the tour just taught.

---

## Principles

1. **The tour is the source of truth.** Every activity must be answerable from the tour alone, and verifiable against its code, diff, diagram or `remember` points. No outside trivia, no file names.
2. **Free recall stays.** At least one open question per quiz, always. Activities are additional lenses, not a replacement for producing an answer from memory.
3. **Match the material, don't force it.** A tour with no diagram gets no diagram puzzle. If nothing fits, the quiz is free recall and that is fine.
4. **Short and low-stakes.** The quiz stays its current length: activities substitute for recall questions one-for-one, so a three-question quiz is still three items. Each runs about a minute. No timer, no lives, no streak guilt. A wrong answer invites another try; it never takes something away.
5. **Recognise only what can't be faked.** Prefer construction where the reader builds, orders, traces or predicts. Multiple choice is fine when the point is to discriminate — a cost, the missing node, the failing test — rather than to recognise a label. When an activity is multiple choice, its options are drawn from the tour so elimination cannot beat understanding.
6. **Adapt to level.** New and junior readers get word banks, options and hints. Mid and senior readers get free text and fewer scaffolds.
7. **One clear failure.** When an answer is wrong, show the one edge, line or assumption that breaks, then let them retry once before revealing the answer.
8. **Instant where it is checkable.** Multiple choice, dropdowns, ordering and matching grade the moment the reader commits. Free-text answers go to Claude, which reads them and returns a verdict and feedback in the same card, so the reader can retry without leaving the quiz. When the machine knows the answer, the feedback should arrive with no extra click.
9. **Answers survive navigation.** Text typed and puzzle state arranged must still be there when the reader comes back. Losing a half-written answer to a re-render is a bug, not a fresh start.

---

## The activities

Each activity lists what tour content it needs, how it plays, and roughly what it costs to build. Effort is S (renderer + grading only), M (needs authoring or a small parser), L (new interaction model).

Activities with a checkable answer — order, missing piece, match, fill the gap, rebuild the contract, cost check, pick the test and each trace hop — grade on commit. The free-text ones — what breaks? and predict the output — show the model consequence after the reader submits, because there is no single string to compare against.

### 1. Order the flow

**Reads well after:** a tour whose overview or a step contains a Mermaid flowchart, sequence diagram or state diagram — an architecture or request flow.

**The activity:** shuffle the diagram's nodes or messages. The reader puts them back in order by tapping, dragging, or moving items with the keyboard. On check, Braniac draws the connections and marks the first broken edge.

**Example:** a tour of an OAuth callback shows `Browser → /callback → verify state → exchange code → set session cookie`. The puzzle gives those five boxes out of order.

**Why it works:** it tests the causal chain, not the labels. A reader who remembers the words but not the order gets it wrong immediately, which is exactly the confusion worth catching.

**Effort:** M. The ordered list should be authored alongside the diagram; deriving it from arbitrary Mermaid is fragile. A simple `flowchart LR` with no branches can be parsed as a fallback.

**Variants:** hide one node and ask which belongs *and* where it connects; or show the order and ask which edge is wrong.

---

### 2. The missing piece

**Reads well after:** a tour with an architecture diagram, a component map, or a data-flow diagram.

**The activity:** render the real diagram with one node greyed out, label it `?`, and show four candidates below. The reader picks the component that belongs there, then sees the node fill in with its connection to the rest of the diagram.

**Example:** a tour of a sync worker shows `queue → worker → parser → database`; the `parser` node is hidden and the options are `parser`, `scheduler`, `webhook`, `cache`.

**Why it works:** it forces the reader to use the diagram's structure — what comes before and after — rather than remembering a list. It is also the cheapest real diagram puzzle to build, because the diagram already exists and only one node changes.

**Effort:** S–M. Hide a node and supply three plausible distractors.

---

### 3. Match the pieces

**Reads well after:** a tour with a diagram of components, a glossary of four or more terms, or a `types` section.

**The activity:** two short columns. Match each component, term or type to its job or definition. On check, correct pairs lock together; wrong pairs shake and can be retried.

**Example:** `RecallItem ↔ a saved question`, `ActivityView ↔ a puzzle card`, `GuideState ↔ what the sidebar renders`. Or, for an architecture tour: `API ↔ validates and routes`, `service ↔ applies the rule`, `repository ↔ talks to the database`.

**Why it works:** it tests whether the reader can distinguish the pieces, which is the failure mode after a dense overview: the names are familiar but their boundaries are not.

**Effort:** S. The glossary already gives term/definition pairs; the only authoring is picking the best four to six.

---

### 4. Fill the gap

**Reads well after:** a step with a compact but load-bearing line — a guard clause, a `typeof` check, a join, a transaction, a retry condition.

**The activity:** show the step's real code with one expression replaced by a blank. The reader types the expression, or picks from a small bank for new/junior levels. The surrounding lines stay visible, so the task is about the idea, not memorising syntax.

**Example:**

```ts
if (___) {
  return response.status(400).json({ error: 'invalid state' });
}
```

The answer is the state comparison, not a trivia fact about OAuth.

**Why it works:** it is the generation effect in miniature. The reader has to reconstruct the decision, and the code gives immediate, unambiguous feedback.

**Effort:** M. Needs the exact blank span in the code and a canonical answer; distractors are optional.

**Variant:** **Order the lines** — for a short function, shuffle its lines and ask for the correct order. Better than a full reorder for long blocks, where it becomes busywork.

---

### 5. What breaks?

**Reads well after:** a step with a `note`, an error path, a diff, or a refactor. Especially `errors`, `async` and `security` tours.

**The activity:** show the step's code with one line removed or altered, highlighted in the diff style the reader already knows. Ask what now happens: which request fails, which record is left behind, which check is skipped. The reader answers in free text and clicks **Check answer**. Braniac sends the answer to Claude, which says what is missing and invites another try; when the answer lands, the activity locks in and shows the step's rationale. After a few attempts Claude may state the model answer.

**Example:** remove the `state` comparison from an OAuth callback and ask what an attacker can now do. Or change `await` to a fire-and-forget call and ask which failure becomes invisible.

**Why it works:** it tests the causal link between a line and a behaviour, which is what "understanding the change" actually means. It is also the closest activity to real code review.

**Effort:** M. Needs the mutated snippet and a one-sentence consequence; both are usually already implied by the step's `note`.

**Variant:** **The incident call** — a two- or three-step branch: "the retry fires twice; what happens next?" then "which guard would have prevented it?" Good for async and error-handling tours.

---

### 6. Predict the output

**Reads well after:** an algorithmic step, a data transform, a reducer, a memoised function, or anything with a small, clear input.

**The activity:** show the function and one concrete input; ask for the returned value, the final state, or the number of queries. Free text for mid/senior, a small set of values for new/junior.

**Example:** given `dedupe(['a', 'b', 'a'])`, what is returned, and how many times does the inner `includes` run?

**Why it works:** it turns "I followed the explanation" into "I can execute it", which is the difference between recognition and understanding.

**Effort:** M. Needs a genuinely small input and a deterministic answer; avoid examples where the output depends on environment or timing.

---

### 7. Trace the request

**Reads well after:** a data-layer, API or multi-service tour — anywhere a value moves through several pieces.

**The activity:** start with an input (`POST /upload`, a new user record, a webhook payload) and ask the reader to choose each next hop from two or three options. Each correct hop reveals the next fork; a wrong hop shows where the value would actually go and why that path is wrong.

**Example:** `upload → validate → store → enqueue → worker → notify`, with a fork at "what happens before the file is written?".

**Why it works:** it tests the path as a sequence of decisions, not a memorised list. The forks are where real understanding lives: why validate here and not there, why enqueue before or after the write.

**Effort:** L. Needs authored hops and forks; the payoff is high for architecture-heavy tours.

---

### 8. Rebuild the contract

**Reads well after:** an `api` or `types` section — a route, a request/response shape, a validation rule, a status code.

**The activity:** give the client call or the handler signature, then ask the reader to assemble the contract from pieces: method, path, body shape, success status, error status. Or show a type and ask which runtime value satisfies it.

**Example:** `POST /tours/:id/recall` with `{ rating: 'got-it' | 'shaky' | 'missed' }`, `201` on create, `409` if the tour is already closed.

**Why it works:** contracts are where small misunderstandings become integration bugs. Assembling the pieces is more diagnostic than reciting them.

**Effort:** M. Needs the pieces and one valid combination; the tour's API step usually has most of them.

---

### 9. Cost check

**Reads well after:** any tour where a step carries `complexity` — loops, nested lookups, sorts, batching, N+1 queries.

**The activity — name the cost:** show the step's code and three dropdowns: **time**, **space**, and optionally **what is `n`?** The reader picks from a short list of Big-O values and input meanings, then checks. Braniac reveals the correct row, highlights the line that dominates, and shows the `complexity.note`.

```
Time complexity   [ O(n²)      ▾ ]
Space complexity  [ O(n)       ▾ ]
What is n?        [ order count ▾ ]
```

The options should be plausible neighbours, not a giveaway: `O(1)`, `O(log n)`, `O(n)`, `O(n log n)`, `O(n²)`. Accept equivalent spellings (`O(N)`, `O(n) time`) during grading. Include "Not sure" as an honest answer that keeps the puzzle open for another try.

**Why it works:** complexity is easy to nod along to and hard to apply. A dropdown still makes the reader commit to a claim, and asking what `n` is catches the reader who remembered "it's O(n)" without knowing what is being counted — the exact gap the tour's `complexity` note is meant to close.

**Effort:** S. The `complexity` fields already hold the answer; this is one of the cheapest activities to ship. The dropdowns work at any sidebar width and need no drag, canvas or parser.

**Variant — cost sort:** show two or three implementations of the same job and ask the reader to order them by cost or pick the cheaper one. Reveal the Big-O and the line that dominates.

**Example:** `seen.includes(id)` inside a loop versus a `Set` lookup; `O(n²)` versus `O(n)`.

**Effort for the variant:** M. The authoring is the alternative snippet.

---

### 10. Pick the test

**Reads well after:** a `tests` section, or any change with a clear regression risk.

**The activity:** describe a plausible regression and ask which test case would catch it — or show a test and ask which behaviour it fails to cover. Then reveal the missing assertion.

**Example:** "The retry now succeeds on the second attempt but the code still reports failure. Which test would catch that?" with options for the first-attempt success, the second-attempt success, and the exhausted-retry case.

**Note — which scenarios are tested?** The gentler version asks the coverage question directly as multiple choice: show a test and ask *which scenarios it actually tests*. The reader ticks the covered cases (valid input, empty input, retry, timeout, malformed body) and the answer is graded against what the assertions genuinely exercise. This needs no invented regression — only the test and its real cases — and it catches the reader who thinks a test proves more than it does.

**Why it works:** it connects the change to its safety net. Readers who can name the test that would fail, or the case a test silently misses, understand the behaviour better than readers who can only describe it.

**Effort:** M. Needs a regression scenario and options grounded in the tour's tests; the coverage version needs only the test and its cases.

---

## Choosing activities

The quiz should reflect the tour, not a fixed rotation. Selection uses signals that already exist in the tour.

| Signal in the tour | First choice | Fallback |
|---|---|---|
| Mermaid flowchart, sequence or state diagram | Order the flow | The missing piece |
| `api` section | Rebuild the contract | Trace the request |
| `tests` section | Pick the test | What breaks? |
| One or more steps with `complexity` | Cost check (dropdowns) | Predict the output |
| `types` section or four-plus glossary terms | Match the pieces | Fill the gap |
| Dense step with a guard, cast or join | Fill the gap | What breaks? |
| Refactor or diff-heavy step | What breaks? | Fill the gap |
| `note` about errors, async or security | What breaks? | The incident call |
| `data` section or a query/migration | Trace the request | Order the flow |
| Nothing suitable | Free recall | — |

Selection rules:

- **One item per quiz slot.** Activities substitute for recall questions one-for-one, so the total always equals the profile's quiz length (three or five). A three-question quiz holds at most two activities; a five-question quiz holds up to four.
- **One free-recall question minimum**, placed last. It is the strongest signal of whether the reader can explain the change.
- **One activity from the strongest signal**, and the rest fill section coverage.
- **No repeated kind** unless the quiz has five slots and the tour genuinely has two good instances.
- **Fall back silently.** If the tour has fewer than three steps, or no signal clears the bar, run the existing recall quiz unchanged.
- **Adapt, don't decorate.** New/junior get options and hints; mid/senior get free text and one retry. Senior readers should not be handed a four-option quiz about `await`.

### Following the reader

The plan is made when the quiz opens, not when the tour is written, so it can follow what the reader did on the way:

- **Quick checks.** Each recall question is offered, collapsed, as a quick check on its `step`. An answer given there is graded the same way and counts for the quiz; the quiz always keeps it and marks it "Answered during the tour".
- **Questions asked.** Steps the reader asked Braniac about move their recall questions and activities ahead of authored order. The grading prompt also carries those questions, so feedback can connect to them.
- **A spare.** Claude writes one recall question more than the quiz length, so this ranking has something to choose from.
- **For you.** One recall question always ties the change to the reader's topics or goal, and any question may carry a one-line `why` shown under it. The quiz header shows the goal in their own words.

Worked mixes for an OAuth-and-retry tour, showing substitution:

**Three-question quiz** (the default):

1. **Order the flow** — the callback sequence diagram from the overview.
2. **Fill the gap** — the `state` comparison in the callback.
3. **Free recall** — why the code is exchanged server-side rather than in the browser.

**Five-question quiz** (long):

1. **Order the flow** — the callback sequence diagram from the overview.
2. **Fill the gap** — the `state` comparison in the callback.
3. **What breaks?** — remove the `await` on the token exchange.
4. **Pick the test** — which test catches the double retry still reporting success.
5. **Free recall** — why the code is exchanged server-side rather than in the browser.

---

## Where the material comes from

Activities can be **derived** from the existing tour, **authored** by Claude alongside the tour, or both. The recommended split is: author the answer key, derive the scaffolding.

| Activity | Derivable from today's tour | Needs authoring |
|---|---|---|
| Order the flow | Simple fenced flowcharts | Ordered nodes and edges for anything branching |
| The missing piece | Diagram source | Which node to hide, three distractors |
| Match the pieces | Glossary pairs | Better component/role pairs |
| Fill the gap | Code, `remember` | Exact blank span, canonical answer |
| What breaks? | Code, diff, `note` | Mutated line, one-sentence consequence |
| Predict the output | Code | Small input, expected result |
| Trace the request | Sections and steps | Hops and forks |
| Rebuild the contract | API step code | Contract pieces and valid combination |
| Cost check | `complexity` fields — dropdowns need no authoring | Alternative snippet for the sort variant |
| Pick the test | `tests` section | Regression scenario and options |

Four guardrails matter more than the split itself:

- **Verify before showing.** A deterministic check in the plugin: the order is a permutation of the nodes, the cloze answer appears in the code, every option ID exists, the contract's success status matches the handler. If verification fails, drop the activity and fall back to recall.
- **Every activity has an `explain`.** One sentence saying why the answer is right, using the step's own words. No explanation, no activity.
- **Distractors come from the tour.** Wrong options are real glossary terms, real section names, other real diagram nodes, or the alternatives the step already mentions. Never invent them. This keeps elimination from beating understanding and makes authoring cheaper.
- **Ship or drop, no in-between.** An activity ships only if it has an `explain`, passes verification, maps to a rating, and its distractors trace to the tour. Anything else falls back to recall silently.

---

## Fitting the existing quiz

Keep `tour.recall` exactly as it is. Add an optional activity list next to it:

```ts
type QuizActivity = {
  id: string;
  prompt: string;
  concept?: string;
  step?: number;
  explain: string;
} & (
  | { kind: 'order-flow'; payload: { nodes: { id: string; label: string }[]; edges: [string, string][]; answer: string[] } }
  | { kind: 'missing-piece'; payload: { nodes: { id: string; label: string }[]; blank: string; options: string[]; answer: string } }
  | { kind: 'match'; payload: { pairs: { left: string; right: string }[] } }
  | { kind: 'cloze'; payload: { code: string; options?: string[]; answer: string } }
  | { kind: 'what-breaks'; payload: { code: string; change: string; answer: string } }
  | { kind: 'predict-output'; payload: { code: string; input: string; options?: string[]; answer: string } }
  | { kind: 'trace-request'; payload: { input: string; hops: { id: string; options: string[]; answer: string; why: string }[] } }
  | { kind: 'contract'; payload: { pieces: { field: string; options: string[]; answer: string }[] } }
  | { kind: 'cost-check'; payload: { code: string; answer: { time: string; space: string; n?: string } } }
  | { kind: 'pick-test'; payload: { scenario: string; options: string[]; answer: string[] } }
);
```

The `payload` is a discriminated union on `kind`, so the plugin can verify each payload against its kind before the player sees it: an `order-flow` answer must be a permutation of its nodes, a `cloze` answer must appear in its code, and every option in `pick-test`'s `answer` must be one of its `options`. The shared envelope (id, prompt, concept, step, explain) means the player, telemetry and learning store do not grow per activity type.

Flow:

```
last step ──► activity 1 ──► activity 2 ──► free recall ──► summary
                   │              │              │
                   └──────────────┴──────────────┴──► save the result
```

**Authoring and validation.** The tour skill writes `activities` in the same `start_tour` call as `recall`; the plugin's `mcp__braniac__start_tour` handler in `claude-plugin/braniac/hooks/register.ts` validates them with a per-kind schema (like `toRecall` today) before writing the tour, so a malformed payload never reaches the player. Authoring is flat — `kind`, `explain`, `step`, `code`, `answer`, `nodes` and so on sit on the activity itself — and the plugin folds them into the typed `payload` below. A missing `prompt` gets a per-kind default, and `what-breaks`/`cost-check` borrow the step's code when `code` is omitted.

**Grading feeds the same learning store.** Objective activities grade instantly and map to the existing ratings:

- correct on the first commit → `got-it`
- wrong first, correct after feedback and a retry → `shaky`
- wrong after the retry → the answer is revealed and the card stays open until it lands
- skipped → `missed`

The first committed answer decides the rating; a retry changes what the reader sees, not the score. That keeps the learning record honest while still letting the retry do its teaching. Free-text activities and recall answers send the answer to Claude, which returns a verdict: correct on the first check → `got-it`, correct after a retry → `shaky`, and a retry leaves the item unrated so the reader can try again.

For partial-credit activities (order the flow, match), count misplaced pieces: none → `got-it`, up to half → `shaky`, more → `missed`. Normalise notation before grading dropdowns (`O(N)`, `O(n) time` and `n²` all match `O(n²)`). Convert the activity into a `RecallItem` with the prompt as `question` and `explain` as `answer`, carry its `concept` and `step`, and record it like a recall answer. No second progress system.

**Inline or end-of-tour?** Start at the end, where the quiz already lives. A later option is an inline "Try it" card after a diagram-heavy step, but that changes the reading rhythm and should be a separate decision. Do not do both in the first release.

### Draft answers survive navigation

The guide re-renders its HTML on every state push, so a field's value cannot live only in the DOM. Keep drafts in memory alongside the existing rating cache. `shared/guideScripts.ts` already does this with `ratedRecall`: a `Map` keyed by the recall item id that `restoreRecall` reads after each render. Add a parallel map for answers:

```ts
type QuizDraft = {
  text?: string;
  selections?: Record<string, string>;
  order?: string[];
  touchedAt: number;
};

const draftAnswers = new Map<string, QuizDraft>();
```

Rules:

- **Key by `recallId` or `activityId`**, so a draft follows its card across screens.
- **Write on `input` and `change`, not on blur.** A screen change mid-typing must not drop the last keystrokes.
- **Restore in the same pass as `restoreRecall`**, before diagrams render, and only for cards that have not been submitted.
- **Keep drafts in the shared client script.** Both the VS Code webview and the CLI sidebar load it, so one implementation covers both players.
- **Do not post every keystroke to the host.** The in-memory map covers screen changes; send the answer on submit or rating exactly as today.
- **A restored draft is not an attempt.** It never changes the rating or counts as a retry; only the first submitted answer does.
- **Clear on finish.** Drop a draft when its quiz is closed or the tour ends. Keep it while the quiz is open.
- **Accept loss on reload.** In-memory drafts disappear if the webview or CLI page reloads. That is fine for this change. Persisting drafts to `~/.braniac` is a later decision, and if added should be per tour and per card, expiring with the tour.

---

## UX rules

- **The source stays visible.** Show the real diagram or code behind the puzzle. The activity should feel like manipulating the tour, not a detached test.
- **One activity per screen**, progress dots, and a visible **Skip**. Skipping is a `missed`, not a failure state.
- **Never lose a draft.** Typing, selecting an option, or arranging a puzzle is kept in memory per card. Changing screens, opening a diagram, or leaving the quiz and coming back restores it exactly. A draft is not an attempt and does not affect the rating.
- **Grade on commit, not on a separate reveal.** A dropdown or option shows correct/incorrect as soon as it is chosen; an order or match grades when the set is complete. A **Check** button exists only where partial progress is meaningful, and it never hides the answer behind a second step. Free text uses **Check answer**, which sends it to Claude and shows the feedback in the card.
- **Feedback names the break.** "The worker runs before `validate`, so a malformed file reaches the parser" beats "Incorrect". The explanation appears in the same beat as the result, not on a later screen.
- **Retry, then reveal.** The retry is where most of the learning happens; the reveal is the safety net, and the card still stays open until the answer lands.
- **Undo, don't skip.** A half-built order or match can be reset to empty, so the reader never has to abandon a card to start over.
- **Tap, don't drag.** The sidebar is narrow and drag-and-drop is poor on trackpads and inaccessible. Use tap-to-place or up/down buttons, with drag as an enhancement.
- **Keyboard and screen reader first.** Every reorder is operable with arrow keys; feedback uses `aria-live`; correctness is never colour-only.
- **No timers and no leaderboards.** Brain cells are private and only move when a quiz is answered or finished; a skipped quiz shows a sad state rather than a broken streak. See `docs/rewards.md`.
- **Reduced motion respected.** Shake and snap animations degrade to a static state change.

A card for the flow puzzle:

```
┌──────────────────────────────────────┐
│ LOCK IT IN · 2 of 4                  │
│ Put the callback flow back in order  │
│                                      │
│  ┌────────────────┐ ┌──────────────┐ │
│  │ 1  verify state│ │ 2  exchange  │ │
│  └────────────────┘ └──────────────┘ │
│  ┌────────────────┐ ┌──────────────┐ │
│  │ 3  set cookie  │ │ 4  redirect  │ │
│  └────────────────┘ └──────────────┘ │
│                                      │
│  [ Check ]                    [Skip] │
└──────────────────────────────────────┘
```

---

## What not to do

- **Don't replace free recall.** Recognition feels smoother and teaches less. The quiz should still make the reader produce an answer from nothing at least once.
- **Don't make elimination the strategy.** Distractors must be plausible and drawn from the tour; three absurd options turn the activity into a coin flip. Four options is a 25% guess floor — keep the set small and real, and make "Not sure" a rating, not a fifth option.
- **Don't test labels.** "What file is this in?" and "what is the function called?" are not understanding.
- **Don't invent.** If the tour does not establish the answer, the activity does not ship. A wrong puzzle is worse than no puzzle.
- **Don't force one per tour.** Some changes are three lines of config. Recall is the correct quiz for those.
- **Don't punish.** A missed activity should invite another try, never remove progress or lock the next tour.
- **Don't reset a field on re-render.** A re-render is not a new question. Restoring the draft is part of rendering, not a nicety.
- **Don't add a second progress system.** One learning store, one place that knows what was answered.

---

## Rollout

**First release — four kinds.** Fill the gap, Order the flow, What breaks? and Cost check. These cover the common tour shapes (code, diagram, causality, algorithmic cost), mostly reuse existing data, and share the same answer/explain envelope. A quiz still substitutes them for recall questions one-for-one. Cost check is the cheapest of the four: the `complexity` fields already hold the answer, so it is a rendering job.

**Status.** These four are implemented: the tour skill writes them, `mcp__braniac__start_tour` validates them in `claude-plugin/braniac/hooks/register.ts`, and both players render and grade them. The other six kinds above remain design-only and are not accepted by the schema yet.

**Second wave.** The missing piece, Match the pieces, Rebuild the contract. Diagram, `types` and `api` tours get their puzzles; all three are S–M effort.

**Third wave.** Predict the output, Trace the request, Pick the test. These need more careful authoring and verification (Trace the request is a new interaction model), and benefit from data on which sections readers actually finish.

**Signals to watch** (via the existing opt-in telemetry, never content):

- completion and skip rate per activity kind — skip above ~10% is a red flag
- first-try accuracy per kind — aim for 55–80%; below is too hard, above is too easy
- seven-day recall retention for ideas introduced by an activity versus free recall — within a few points is fine; a large gap means the activity is decoration
- time spent per activity — beyond ~90 seconds means the interaction is too heavy
- whether readers with `new`/`junior` levels use the provided options

If an activity has a high skip rate and no retention benefit, it is decoration. Cut it.

---

## Open questions

- Should activity results and recall results share one mastery signal, or stay separate?
- How much authoring budget per tour is acceptable? Activities add output tokens and latency to the tour call.
- Does the history show per-topic mastery, or just the raw answers?
- Should "puzzles" be a separate opt-in from the quiz, for readers who want recall only?
- Do we track which diagrams the reader opened locally, so a diagram they engaged with outranks one they scrolled past?
