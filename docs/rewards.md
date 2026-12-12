# Rewards

Braniac rewards remembering. The unit is a finished quiz, not a tour opened, a minute in
the sidebar or a question asked.

The system is local, private and shared by the VS Code extension and the CLI. It lives in
the same `~/.braniac/learning.json` that already stores recall items, so both players see
the same score and the same history.

Our earlier design note argued against scores. The product has since chosen a narrower
version: a private **brain cells** counter and a few one-time badges. Nothing is ever taken
away: a wrong try invites another one, and skipping a quiz costs nothing. There are still no timers, no leaderboards, no back end and no account.

---

## What earns brain cells

Points are recorded in the ledger as listed below. No event is negative.

| Event | Points | Notes |
|---|---|---|
| Answer correct on the first try | **+3** | `got-it` |
| Answer correct after a retry | **+1** | `shaky` |
| Free-text answer needs a retry, or is close | **0** | The card stays open until it lands |
| Reader marks a question "Not yet" | **0** | `missed` |
| Finish every item in the quiz | **+2** | Once per tour |
| Finish every item getting it first try | **+3** | *Clean Sweep* bonus |
| Skip a quiz | **0** | Nothing is taken away |

Recovering an item that was missed earns its full answer reward and the one-time
*Recovery* badge. A retry inside the same quiz is not a recovery.

Ledgers written by older versions can hold negative `miss`, `skip` or `answer` events.
They are kept on disk but count as zero, so an old penalty no longer lowers any total.

A correct answer gets a small inline reaction: a happy brain with the points gained. A
wrong one keeps the card open with a short nudge, so the retry does the teaching.

The wording stays kind and a little wry; a wrong answer is another attempt, not a verdict
on the reader.

### Checking an answer

Claude grades free-text answers with one of three verdicts: **correct** locks the card,
**close** keeps it open under a "Nearly there" label with the one missing piece, and
**retry** keeps it open with a nudge. Claude only picks a check up when its session is
idle, so a check that gets no reply within a minute stops waiting: the card says so,
**Check again** comes back, and **Show model answer** reveals the answer with "I had it"
(`shaky`) and "Not yet" (`missed`). The same choice appears after a third try.

### Badges

Badges are private souvenirs, earned once and stored with the ledger.

| Badge | Earned by |
|---|---|
| **First Light** | The first correct answer ever |
| **Clean Sweep** | A quiz where every item is `got-it` |
| **Recovery** | Turning a missed item into a correct one |

### Tiers, milestones and retention

The all-time total is given a shape so it reads as growth rather than a tally.

| Tier | Starts at | One line |
|---|---|---|
| **Fresh Mind** | 0 | Every brain starts here. |
| **Well-read** | 25 | The patterns are starting to stick, not just the words. |
| **Sharp** | 60 | You remember the reasons, not just the names. |
| **Encyclopedic** | 120 | A crowded head, in the best way. |

Tiers are derived from the existing total, not stored, so changing the thresholds
re-labels history without migrating any data. The card and the brand chip show the distance
to the next tier ("18 brain cells to Sharp") and a small progress bar, along with the
current tier's description. At the top tier the line becomes "Top tier reached." Nothing
new can be earned by opening a tour or leaving the window open; the ladder only measures
recall.

Two stats make the number mean something beyond volume:

- **Kept** — the share of reviewed items last rated `got-it` or `shaky`, shown as
  "You've kept 82% of what you reviewed · 9 of 11." Recovery is the only way to move it up
  for an item already reviewed, which puts the emphasis on repairing gaps.
- **Strongest topic** — the section kind (`api`, `logic`, `ui`, …) with the best kept ratio
  among topics with at least two reviewed items. It is personal: there is no comparison
  with anyone else. Items record their section kind when seeded, so topics appear for
  quizzes taken after this change; older items simply have no topic.

The card's mascot carries the visual progression: a soft pink glow at **Well-read**, a gold
glow and a few neurons at **Sharp**, and a stronger, gently twinkling gold aura at
**Encyclopedic**. The brand-bar mascot picks up the same glow everywhere, using
`body[data-tier]`, so progress is visible outside the empty state too.

### Skipping a quiz

**Back to the tour** always closes the quiz without changing the score, so the reader can
look at the code and come back later. Answers already given stay locked when they return.

A separate **Skip quiz** button appears in the quiz footer. Before anything is answered,
it records a zero-point marker and opens the result page with a waving brain:

> No problem. You skipped the questions, and it costs nothing. Your next tour is a fresh
> start.

The result page offers **Back to the tour** and **End tour**. Ending a tour from inside an
unanswered quiz skips it the same way.

Leaving part-way through is not a skip. Answered items keep their own rewards, and there is
no completion bonus.

---

## What is stored

`learning.json` is now version 2:

```jsonc
{
  "version": 2,
  "items": {
    "<session>:<tour>:<index>": {
      "question": "…",
      "answer": "…",
      "sectionKind": "api",
      "why": "…",
      "attempts": 2,
      "attemptedAt": 1730000000000,
      "lastRating": "got-it",
      "lastReviewedAt": 1730000000000
    }
  },
  "checks": {},
  "rewards": {
    "answer:<item-id>": {
      "id": "answer:<item-id>",
      "kind": "answer",
      "value": 3,
      "at": 1730000000000,
      "sessionId": "…",
      "tourId": "…",
      "itemId": "…"
    }
  }
}
```

Version 1 files load unchanged: `rewards` defaults to `{}`, and `attemptedAt` falls back to
`lastReviewedAt`. Badly shaped entries are dropped rather than failing the whole file.
`sectionKind` and `why` are additive: items saved before they existed load without them.
An unknown section kind is dropped. Tiers, retention and topic strengths are computed at render time
and are never written to disk.

Ledger keys make awards idempotent:

- `answer:<item-id>` keeps one score per question and updates it if the item is
  recovered.
- `quiz-complete:<session>:<tour>` holds the completion bonus.
- `skip:<session>:<tour>:<started-at>` marks a skipped quiz, worth zero.
- `miss:<item-id>:<n>` is no longer written; older entries count as zero.
- `badge:<badge>[:suffix]` stores a one-time souvenir.

A replayed tour does not pay out again: the events already exist, so the ledger does not
duplicate them.

---

## What the guide shows

- **Brand bar**: a small brain cells chip, visible on every screen, showing the all-time
  total. Its tooltip adds the tier, the distance to the next tier and the number of finished
  quizzes. It stays hidden until the first quiz, and the mascot beside it brightens with
  the tier. A settings gear beside it opens the topic editor.
- **Empty state**: a "Your brain cells" card with the mascot, the all-time total, the
  current tier and its one-line description, the distance to the next tier with a progress
  bar, the kept ratio, the strongest topic, the number of quizzes finished, the brain cells
  gained in the last seven days and any badges. Topics of interest are no longer listed
  here; they live behind the settings gear.
- **Quiz header**: the reader's goal in their own words ("Towards: …") when they gave one,
  total brain cells, brain cells earned in this sitting, answers correct.
- **Each item**: a compact reaction with the mascot and the points gained; a miss shows the
  sad brain and a short note without a negative badge.
- **Quiz footer**: **Back to the tour** on the left and **Skip quiz** on the right.
  Nothing is lost by going back. Once every item is answered, **Skip quiz** becomes
  **Complete Tour**.
- **Result page**: a following page, reached with **Complete Tour** or **Skip Quiz**. It
  shows the celebration card with the sitting's points, the all-time total, the number of
  quizzes finished and any new badges. A completed result offers **Back to the tour** and
  **Complete Tour** to end the tour.
- **Skipped quiz**: the same result page with a waving brain, the note that skipping costs
  nothing, **Back to the tour** and **End tour**.

The mascot has a happy face and a sad face (down-turned mouth, brows and a tear). The sad
face only appears on an answer marked "Not yet".

---

## Deliberately not included

- No streak that can break.
- No leaderboard or comparison with other people.
- No reward for opening a tour, asking a question or leaving the window open.
- No notification outside the guide.
- No server, account or telemetry.

If the rewards ever stop helping learning, the counter can be removed without touching the
learning data. The quiz, the ratings and the model answers are still useful on their own.
