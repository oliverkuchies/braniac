# Braniac

AI is writing more of the code you ship. It's a fast way to deliver — and an easy way to stop learning.

Braniac turns each change Claude Code makes into a guided tour inside your editor: what it does, the patterns behind it, the trade-offs, the terms worth knowing. It adapts to the topics you want to learn and keeps a history of past tours, so every task still teaches you something instead of becoming a diff you approve without understanding.

Under the hood, the Claude Code plugin builds a block-by-block tour after a turn that edits files. The VS Code extension, the IntelliJ IDEA plugin and the CLI browser sidebar play it: each block is highlighted in the editor (or shown in the browser) and explained in a Guide sidebar, tool window or browser window, with sections, diagrams, glossary tooltips, complexity notes, project history, and Ask that sends questions back to Claude. Every player talks to the plugin through the same JSON files in `~/.braniac/`.

## Install

- **VS Code:** search for Braniac in the [VS Code Marketplace](https://marketplace.visualstudio.com/search?term=braniac&target=VSCode), or install `braniac.vsix` from the [releases](https://github.com/oliverkuchies/braniac/releases).
- **IntelliJ IDEA:** install Braniac from the [JetBrains Marketplace](https://plugins.jetbrains.com/search?search=braniac).
- **Claude Code CLI:** from a checkout of this repository, build once and launch the browser sidebar in the project you are working in:

  ```sh
  npm install && npm run cli -- /path/to/your/project
  ```

  The CLI watches the folder (the current directory by default), opens a dark Guide in a browser window, and prints its local address. Keep that window beside your terminal: tours appear automatically, with Back/Next, the Ask box and Alt+] / Alt+[ / Alt+/. Use `--no-open` to open the address yourself, `--theme light` for a light sidebar, `--theme auto` to follow your system, or `npm link ./cli` once to get a `braniac-sidebar` command anywhere.
- **Claude Code plugin:** add the plugin marketplace and install Braniac:

```sh
claude plugin marketplace add oliverkuchies/braniac
claude plugin install braniac@braniac --scope user
```

Then start a new Claude Code session or run `/reload-plugins`.

The first session asks which editor or terminal you use and gives the matching setup steps. Run `/braniac:setup` at any time to change the answer.

## Repository

- `shared/`: the editor-independent Guide: protocol types, sections, topics, HTML/CSS, the browser renderer and the CLI page shell
- `src/`: the VS Code extension
- `intellij/`: the IntelliJ IDEA plugin (Kotlin, Gradle, JCEF)
- `cli/`: the browser sidebar for terminals: local server, bridge polling, history and profile IO
- `claude-plugin/braniac/`: the Claude Code plugin (hooks, tools and skills)
- `fixtures/demo/uploads-service/`: the sample workspace used by the demo tour, Storybook and the e2e suite
- `test/`: `node:test` unit tests
- `e2e/`: Playwright end-to-end tests against real VS Code
- `stories/`: Storybook renderings of the Guide
- `site/`: the Astro promo site
- `.github/workflows/checks.yml`: pinned CI for tests, packaging and the plugin
- `HANDOVER.md`: architecture, bridge protocol, build and release notes

## Build

```sh
npm install

# VS Code extension
npx @vscode/vsce@3.9.2 package -o braniac.vsix
code --install-extension braniac.vsix --force
# then run "Developer: Reload Window" in VS Code

# IntelliJ plugin (JDK 17)
cd intellij
./gradlew buildPlugin
# install build/distributions/braniac-intellij-0.1.0.zip from Settings > Plugins

# CLI browser sidebar
npm run cli:build
node cli/bin/braniac.cjs /path/to/project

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
