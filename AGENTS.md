# Braniac project instructions

OpenCode loads this file automatically and re-reads it after every change, so treat it as the hook that keeps both players in sync.

## After every change

Do not stop at the source edit. Refresh the two surfaces that run Braniac so the change is visible there too:

- **Claude Code plugin:** reinstall the plugin from this checkout so Claude Code picks up the updated plugin, hooks and skills, then reload or start a fresh session:

  ```sh
  claude plugin marketplace add ./
  claude plugin install braniac@braniac --scope user
  # start a new session, or run /reload-plugins
  ```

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
- The Claude Code plugin lives in `claude-plugin/braniac/`. Its hooks write to `~/.braniac/` and its skills drive tours, so plugin-facing copy and behaviour must match the players.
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
