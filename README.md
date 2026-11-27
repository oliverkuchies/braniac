# Braniac

Braniac turns Claude Code's file changes into a guided code review inside VS Code. After a turn that edits files, the Claude Code plugin builds a block-by-block tour; the VS Code extension highlights each block in the editor and explains it in a sidebar, with sections, diagrams, glossary tooltips, complexity notes, project history, and an Ask command that sends questions back to Claude.

The two halves talk through JSON files in `~/.braniac/`.

## Repository

- `src/`: the VS Code extension
- `claude-plugin/braniac/`: the Claude Code plugin (hooks, tools and skills)
- `fixtures/demo/uploads-service/`: the sample workspace used by the demo tour, Storybook and the e2e suite
- `test/`: `node:test` unit tests
- `e2e/`: Playwright end-to-end tests against real VS Code
- `stories/`: Storybook renderings of the Guide
- `.github/workflows/checks.yml`: pinned CI for tests, packaging and the plugin
- `HANDOVER.md`: architecture, bridge protocol, build and release notes

## Install from source

```sh
npm install

npx @vscode/vsce@3.9.2 package -o braniac.vsix
code --install-extension braniac.vsix --force
# then run "Developer: Reload Window" in VS Code

claude plugin marketplace add /path/to/braniac
claude plugin install braniac@braniac --scope user
# then start a new Claude Code session or run /reload-plugins
```

## Test

```sh
npm test          # unit tests
npm run test:e2e  # Playwright against a real VS Code window
npm run storybook # Guide stories on port 6006
```

The e2e suite needs VS Code at `/Applications/Visual Studio Code.app`; set `VSCODE_APP` to override.

## License

MIT. See [LICENSE](LICENSE). Mermaid and its dependencies are covered by their own licences in [ThirdPartyNotices.txt](ThirdPartyNotices.txt).
