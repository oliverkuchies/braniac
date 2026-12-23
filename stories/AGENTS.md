# Storybook sync instructions

`stories/` is the living visual catalogue of the shared tour UI. It must stay in sync with the features users see in the VS Code extension and the CLI, not just compile.

## Mandatory sync rule

When you change any of these files in a way that affects rendered output, state, copy or interaction, update `stories/` in the same change:

- `shared/guideHtml.ts` (layout, panels, state branches, copy)
- `shared/guideCss.ts` (new components, states, themes)
- `shared/guideScripts.ts` (client interactions, onboarding, quiz, glossary, Mermaid)
- `shared/guidePage.ts` and `shared/html.ts` (brand bar, icons, mascots, tooltips)
- `shared/model.ts`, `shared/protocol.ts`, `shared/recall.ts`, `shared/activities.ts`, `shared/pointsService.ts`, `shared/topics.ts` (new state fields or view models)
- `src/sidebar.ts` or `cli/player.ts` (a new field sent in the `render` message must also be added to `stories/support/frame.ts`)

Do not add a new UI state, activity kind, feedback state, panel, or callout without a story that renders it. If a feature has several meaningful states (empty, pending, stale, answered, disabled, paginated, etc.), cover each state with either a separate story or a `play` interaction.

## Coverage map

Keep these areas represented in `stories/`:

- **Home** (`Home.stories.ts`): plugin enabled, disabled and missing; history with project and all-projects scopes, pagination, empty project and no sessions; brain-cell points card and higher tiers.
- **Onboarding** (`Onboarding.stories.ts`): plugin status step, experience level, topics, quiz settings on/off, focus and summary, telemetry opt-in, editing an existing profile.
- **Tour** (`Tour.stories.ts`): overview and `benefit`, section map and summaries, replay badge, queued tours notice, refreshing skeleton, `explain`, `note`, `complexity`, `why`, `take`, `learn`, `watch`, `remember`, diff view, quick check fresh/answered, last step with Finish and food-for-thought, questions with answers, pending, stale, answer-only updates and pagination.
- **Quiz** (`Quiz.stories.ts`): recall items unanswered, close verdict, pending check, checked model answer and ratings; all four activity kinds (`order-flow`, `cloze` free text and choices, `what-breaks`, `cost-check`); checking, stale/self-rate and answered/feedback states; rewards; complete and skipped results; coach feedback.
- **Diagram panel** (`DiagramPanel.stories.ts`): valid Mermaid rendering.
- **Themes**: every story should work in both the dark and light toolbar themes. Do not hardcode colours; use the theme variables in `support/themes.ts`.

## Support conventions

- Render real UI through `renderState`, `guidePageHtml` and `diagramPageHtml`. Do not duplicate markup or mock components in stories.
- Keep demo data in `stories/support/demo.ts` realistic and based on `fixtures/demo/`. Prefer extending the shared fixtures (`demoRecalls`, activities, `tourState` options, `recallState`) over one-off objects.
- `stories/support/frame.ts` must mirror the real player bridge. When the extension or CLI adds a field to the guide `render` message, update `frame.ts` and the story fixtures so the Storybook sidebar matches production.
- Use story `play` functions to open collapsed details or reveal hidden controls when the state is otherwise invisible.
- Preserve existing story IDs and export names unless you are intentionally refreshing the generated screenshots under `site/assets/store/stories/`. New stories should use clear, stable names.
- Keep demo dates relative to `NOW` in `support/demo.ts` so "Today" and "Yesterday" labels stay realistic.

## Verify before handing back

Run the checks that cover story changes:

```sh
npm run typecheck:stories
npm run build-storybook
npm run lint
```

If the visual captures under `site/assets/store/stories/` are part of the change, refresh them with `npm run screenshots:stories` and review the updated images.
