# Contributing to Braniac

Thanks for taking the time to contribute. Braniac is a small project, so a clear issue or a focused pull request goes a long way.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Before you start

- **Bug or small fix:** open a pull request directly, or an issue if you cannot fix it yourself.
- **Larger change:** open an issue first. New panels, changes to the `~/.braniac/` file format, and new players touch both the plugin and the extension, so it is worth agreeing on the shape before you write code.
- **Security problem:** do not open a public issue. Follow [SECURITY.md](SECURITY.md).
- **Usage question:** open an issue with your question.

## What to work on

- Issues labelled `good first issue` are scoped for a first contribution.
- Documentation and copy fixes are welcome, including the promo site under `site/`.
- Tests are always useful, especially e2e coverage for editor behaviour.

## Requirements

- Node.js 26 or newer. `.nvmrc` pins the version CI uses, so `nvm use` is the quickest way to match it.
- npm (the repo commits `package-lock.json`, so use `npm ci`).
- VS Code for running the extension.
- Chromium for the server end-to-end suite, and macOS for the extension smoke suite, which launches the macOS app bundle.

## Set up the repository

```sh
git clone https://github.com/oliverkuchies/braniac.git
cd braniac
nvm use
npm ci
```

`README.md` lists what lives in each folder. In short: `shared/` is the editor-independent tour UI, `src/` is the VS Code extension, `cli/` is the terminal player, `shared/engine/` is the provider-neutral Braniac engine, `claude-plugin/braniac/` is the Claude Code adapter, `opencode-plugin/braniac/` is the OpenCode adapter and `site/` is the Astro promo site.

## Run the extension

Press F5 in VS Code and pick **Run Extension**. The launch config starts `npm run watch` as its pre-launch task, so the extension recompiles when you save. To compile once from the terminal instead:

```sh
npm run compile
```

To try a packaged build:

```sh
npx @vscode/vsce@4.1.1 package -o braniac.vsix
code --install-extension braniac.vsix --force
# then run "Developer: Reload Window"
```

## Run the CLI

```sh
npm run cli:build
node cli/bin/braniac.cjs /path/to/a/project
```

The CLI has no runtime dependencies and ships as a bundled file, so prefer Node built-ins there. Ask in an issue before adding a dependency.

## Run the plugin

```sh
claude plugin marketplace add .
claude plugin install braniac@braniac --scope user
# start a new Claude Code session or run /reload-plugins
```

To try the OpenCode plugin from the checkout, add the `opencode-plugin/braniac` directory to the `plugins` array in `~/.config/opencode/opencode.jsonc`, run `/reload` and use `/braniac-tour` or `/braniac-setup`.

## Releasing

Maintainers publish the extension, CLI and plugin together. See [RELEASING.md](RELEASING.md) for the
version bump, the checks and the tags.

## Checks to run

Run the ones that cover what you changed. CI runs the full set on every pull request.

```sh
npm test                   # unit tests (node:test)
npm run typecheck:stories  # story types
npm run build-storybook    # Tour stories build
npm run cli:build          # CLI bundle
```

If you change dependencies, regenerate the licence notices and commit the result. CI fails when `ThirdPartyNotices.txt` is stale:

```sh
npm run notices
```

The end-to-end suite has two parts. The server suite drives the CLI server and shared tour UI in headless Chromium against a temporary workspace and a temporary `HOME`; it runs on macOS and Linux:

```sh
npx playwright install chromium
npm run test:e2e:server
```

The extension smoke suite drives a real VS Code window against a temporary workspace and a temporary `HOME`. It is a small set of high-level checks and is macOS-only, because it launches the app bundle and opens windows while it runs:

```sh
npm run test:e2e:vscode
```

`npm run test:e2e` runs both. `VSCODE_APP` overrides the VS Code location. `e2e/README.md` explains what each folder covers and what is deliberately simulated.

For plugin changes:

```sh
claude plugin validate claude-plugin/braniac
claude plugin test claude-plugin/braniac
```

For site changes:

```sh
cd site
npm ci
npm run check
npm run build
```

## Style

- TypeScript everywhere, including the plugin hooks and the shared tour UI. Keep shared behaviour in `shared/` so the extension and the CLI both get it.
- Use the existing patterns before adding a new one. There is no lint or formatter step, so match the surrounding code.
- Write English without em dashes. Use a comma, colon, full stop, or parentheses instead. This applies to the README, the site, docs and all user-facing copy.
- User-facing copy exists in the extension, the CLI, the plugin and the promo site. When a message changes, search for the same wording in the other players and update it there too.
- Do not edit generated files by hand: `out/`, `storybook-static/`, `media/mermaid.min.js` and `cli/dist/` are build output, and `ThirdPartyNotices.txt` comes from `npm run notices`.

## Pull requests

- Branch from `main`, open pull requests against `main`, and keep one topic per pull request. Merging a changeset to `main` cuts and publishes the release automatically.
- Add a changeset for user-facing changes with `npm run changeset` and commit the generated file in `.changeset/`. Use `npx changeset add --empty` when no release is needed.
- Write a commit message that says what changed, in the imperative mood.
- Fill in the pull request template. Link the issue it closes.
- Add or update tests for behaviour changes, and a screenshot for visible UI changes.
- CI has to pass before review. The server end-to-end suite runs on Linux; run the extension smoke suite locally on macOS.
- A maintainer reviews every pull request. Expect questions about the bridge format or the shared tour UI when a change crosses players.

## Licence

Braniac is MIT licensed. By contributing you agree that your contribution is released under the same licence. There is no CLA.
