# Making the Braniac UI warmer

Brainstorm for adding warmth to the Braniac experience. "Warm" here means friendly,
human, encouraging and personable — the difference between a tool and a mentor.

## The key insight

The mascot (a brain wearing glasses with a code badge) is charming — and completely
absent from the one place people spend all their time.

Today the logo appears in the README, the VS Code activity-bar icon
(`media/braniac.svg`), the extension/marketplace icon (`media/icon.png`), and the
website nav and footer. But inside the actual tour UI — `shared/guideHtml.ts` and
`shared/guideCss.ts` — there is no logo, no mascot, no character at all: just text and
small monochrome line icons.

That is the single biggest warmth gap, and it is cheap to fix.

---

## Recommended first steps

Highest warmth per unit of effort. All of these touch the same two files
(`shared/guideHtml.ts`, `shared/guideCss.ts`) plus one or two SVG assets, so a first
pass is genuinely small and requires no backend or data-model changes.

1. **Header mascot + wordmark**
   A small, persistent logo + "Braniac" wordmark at the top of the sidebar, so the
   tool has a face and an identity instead of an anonymous list of cards.

2. **Mascot in the empty state and onboarding welcome**
   The `No tour running / Run /braniac:tour` empty section, and the 4-step onboarding
   wizard, are the moments people actually look at. Give both the mascot.

3. **"Braniac is thinking" brain animation**
   Replace the animated ellipsis in the waiting state with a gently pulsing/thinking
   brain. This is the coldest moment in the app and the one users stare at longest.

4. **One illustration pose set**
   A handful of tiny line-art brain poses (thinking, cheering, idle) in the same style
   as `media/braniac.svg`, reused everywhere instead of scattering more generic glyphs.

5. **A small "you" card**
   Level + streak + tour count at the top of the sidebar. Sets up everything else later.

---

## Brainstorm by theme

### 1. Put the mascot where you actually work

- **Header/brand strip** — persistent logo + wordmark at the top of the sidebar.
- **Empty state with the mascot** — the current `No tour running` empty section in
  `guideHtml.ts` is the ideal place for the brain in a friendly idle pose with a speech
  bubble: *"Ask Claude for a change and I'll walk you through it."*
- **Onboarding welcome** — the 4-step wizard already says "Welcome to Braniac"; give it
  the mascot peeking over the headline. Same for the plugin-install cover page
  (`plugin-cover`), which is currently a yellow warning glyph.
- **History empty state** — `history-empty` currently shows a generic history icon; the
  mascot with "your first tour will be kept here" makes "nothing yet" feel intentional.

### 2. Let the brain react (animation)

Everything renders in a webview/CLI page that already loads Mermaid and uses inline
CSS/SVG, so this can all be done with pure SVG/CSS keyframes — no new dependencies,
CSP-safe, and working in both the VS Code and CLI players.

- **"Braniac is thinking"** — the `waiting` state is currently an animated ellipsis
  (`@keyframes dots`). Replace it with a gently pulsing/thinking brain.
- **Idle breathing** — the header mascot subtly "breathes" or the neurons glint
  occasionally, so the sidebar feels alive rather than static.
- **Success spark** — when a recall answer is checked correct, or a section is
  completed, a tiny neuron-fire/glint animation on the mascot or the section dot.
- **Progress bar → living element** — the thin 3px progress line (`renderProgress`)
  becomes a gently animated "learning path" that fills, or a mascot that hops along it.

**Built:** `animatedMascot(className, motion, options)` in `shared/html.ts` wraps the
mascot in a `data-motion` span, and `shared/guideCss.ts` animates it with CSS keyframes.
Every mascot blinks now and then.

| Motion | Where |
| --- | --- |
| `idle` | Header brand, a correct verdict |
| `look` (glances left and right) | "No tour running" home screen, a retry verdict |
| `wave` | Onboarding welcome, the "Quiz skipped" result |
| `think` (head tilt, thought bubbles) | Braniac reading an answer, the tour skeleton |
| `celebrate` (squash-and-jump, sparkles) | A correct answer's reward, the quiz result |
| `nod` | A `close` verdict |
| `sleepy` (eyes half shut, zzz) | No reply from Claude yet |
| `droop` (falling tear) | A wrong answer's reward |

A one-off motion carries `data-motion-once="<key>"`. The client script remembers the keys
it has played, so a re-render goes back to breathing instead of replaying the jump.
`prefers-reduced-motion` turns every mascot animation off.

### 3. Recognition & gentle gamification (local, no accounts)

Braniac is privacy-first and local (telemetry off by default), so gamification must live
in `~/.braniac/profile.json` — no server, no login. That is a strength: streaks and
milestones become private encouragement, not a leaderboard.

- **Streaks** — "3 tours this week" / "2-day streak" quietly shown in the history header
  or interests card. The history data is already there (`historyTypes.ts`).
- **Milestones** — first tour, fifth tour, first question asked, first recall "nailed
  it." Small tasteful badges/toasts, not points. The recall system already records
  ratings and attempts, so "concepts locked in" is trivially computable.
- **Per-topic progress map** — the profile already tracks topics of interest; show a
  small "what you've been learning" map (e.g. "this week: API design ×3, SQL ×2").
- **Recall "last time" is already there** — `recall-last` shows "Last time: got it."
  Could become a friendlier "Mastered 3 of 5" recap.

Caution: gamification is where warmth tips into gimmick fast. Keep everything local and
private, prefer descriptive counts ("you've asked 12 questions") over XP, and never add
streak-loss guilt. A skipped quiz costs nothing; `docs/rewards.md` documents it.

### 4. A real "you" — profile & identity

- **A profile/home card** at the top of the sidebar: level, topics, streak, tour count.
  The data is all there; it just isn't presented as "you."
- **Optional name** — let people add a nickname so Braniac greets *"Morning, Ollie"*
  instead of "Welcome to Braniac." One field, huge warmth-to-effort ratio.
- **Weekly recap** — a small "this week you learned…" summary (computable from history),
  reframing the product from "a tour viewer" to "your learning companion."

### 5. Warmth in the voice (microcopy)

The "senior-engineer friend" voice is already there — extend it to the cold corners.

- **Success messages** — `RATING_LABELS` ("got it" / "missed") could read "Nailed it —
  that's the N+1 pattern" vs. a gentle "That's a tricky one; here's the model answer."
  Never shaming.
- **Failure framing** — "Check again" → "Not quite — have another go."
- **Waiting copy** — "Still waiting. Claude picks questions up once its session is idle"
  is factual but clinical; a warmer version is easy.

### 6. Visual warmth

- **Consistent illustration set** — a handful of tiny line-art brain poses (thinking,
  cheering, explaining, sleepy-idle) drawn in the same style as `media/braniac.svg`,
  used in place of generic icons in key spots.
- **A warm accent** — the highlight color is already a friendly yellow (`#facc15`);
  extend that same warmth into chips, callouts, and the interests card's gradient rather
  than relying purely on VS Code's default blue links.
- **Softening the cards** — slightly rounder corners, more breathing room, warmer
  empty/loading states. Low-risk, invisible-but-felt.
