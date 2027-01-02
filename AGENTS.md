# Braniac project instructions

OpenCode loads this file automatically and re-reads it after every change, so treat it as the hook that keeps both players in sync.

## After every change

Do not stop at the source edit. Refresh the two surfaces that run Braniac so the change is visible there too:

- **Plugins (Claude Code and OpenCode):** reinstall/reload each host:

  ```sh
  claude plugin marketplace add ./
  claude plugin install braniac@braniac --scope user
  # start a new session, or run /reload-plugins
  ```

  For OpenCode, add `./opencode-plugin/braniac` to `plugins` in `~/.config/opencode/opencode.jsonc`, then run `/reload` or start a new session.

- **VS Code extension:** recompile, package and reinstall the extension, then reload the window:

  ```sh
  npm run compile
  npx @vscode/vsce@4.1.1 package -o braniac.vsix
  code --install-extension braniac.vsix --force
  # then run "Developer: Reload Window"
  ```

- **CLI player:** rebuild the bundle whenever shared or CLI code changed:

  ```sh
  npm run cli:build
  ```

## Where changes belong

- Shared tour UI, rendering and state types live in `shared/`. Both the VS Code extension and the CLI consume them.
- Wire host-specific behaviour into every consumer: `src/sidebar.ts` for the VS Code sidebar and `cli/player.ts` plus `cli/server.ts` for the CLI.
- The provider-neutral Braniac engine lives in `shared/engine/`. It owns tour validation, prompts, `~/.braniac/` storage, question polling, diff/source enrichment and auto-tour logic. Hosts implement the contract in `engine/host.ts`; never add Claude-only or OpenCode-only logic to it.
- `claude-plugin/braniac/` is the Claude Code adapter: `hooks/register.ts` maps Claude hooks onto the engine host and `skills/` holds the shared skills. `claude-plugin/braniac/engine/` is a generated copy of `shared/engine/` (run `npm run sync:engine` after editing the engine); it and `skills/` must stay inside this package so Claude Code can install the plugin.
- `opencode-plugin/braniac/` is the OpenCode V2 plugin package: `index.ts` maps OpenCode tools, skills, commands and events onto the shared engine in `shared/engine/` and reads the same skills, with no copied engine code.
- Plugin-facing copy must match the players.
- Storybook is the visual catalogue of the shared tour UI. When `shared/` rendering, state, styling or scripts change, update `stories/` in the same change and follow `stories/AGENTS.md`. Keep `stories/support/frame.ts` aligned with the `render` message fields in `src/sidebar.ts` and `cli/player.ts`.
- Update the same user-facing wording in the extension, the CLI, the plugin and the promo site under `site/`.

## Verify before handing back

Run the checks that cover the change, then report what was refreshed:

```sh
npm test
npm run typecheck:stories
```

Use `npm run build-storybook` (and `npm run lint` when stories or shared files changed) for Storybook and shared UI changes.

Use `npm run test:e2e:server` for the CLI test server suite, `npm run test:e2e:vscode` for the high-level editor smoke suite, and `claude plugin validate claude-plugin/braniac` plus `claude plugin test claude-plugin/braniac` for plugin changes.
