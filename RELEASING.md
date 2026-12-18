# Releasing Braniac

Braniac ships three artifacts from one repository:

- the VS Code extension, published to the Marketplace and attached to a GitHub release
- the CLI browser sidebar, published as a `braniac-<version>.tar.gz` GitHub release
- the Claude Code plugin, served from `main` through the marketplace in this repository

All three share one version, derived from the Changesets files on `dev`.

## Branches

- `dev` is the integration and release branch. Feature and fix pull requests target `dev`, and unreleased changes build up there.
- `main` is a stable mirror of the latest release. Do not target it with feature pull requests. Promote `dev` to `main` after cutting a release.

Keeping production on `main` means the promo site and the Claude Code plugin stay on released code while work continues on `dev`.

## Recording a change

Each pull request that changes user-facing behaviour adds a changeset:

```sh
npm run changeset
```

`npm run new-change` is an alias. Pick the bump (`patch`, `minor` or `major`) and write a short summary. Commit the generated `.changeset/<name>.md` file with the change. For internal or docs-only changes, run `npx changeset add --empty`.

## Cutting a release

Trigger the **New change** workflow on `dev`:

```sh
gh workflow run new-change.yml --ref dev
```

Or open **Actions → New change → Run workflow** and select `dev`.

The workflow:

1. Consumes the pending changesets on `dev` and bumps `package.json` and `CHANGELOG.md`.
2. Runs `scripts/sync-release-version.mjs` to copy the version into `package-lock.json`, `cli/package.json` and `claude-plugin/braniac/.claude-plugin/plugin.json`, and dates the new `CHANGELOG.md` heading (`## <version> - YYYY-MM-DD`).
3. Runs the release checks: lint, unit tests, Storybook types and build, CLI build, and the site check and build.
4. Commits `chore: release v<version>` to `dev` and pushes the `v<version>` and `cli-v<version>` tags.
5. Calls the extension and CLI release workflows to package the artifacts, create both GitHub releases and publish the extension to the Marketplace with Trusted Publishing.
6. Fast-forwards `main` to the release commit, which deploys the promo site and updates the Claude Code plugin.

The workflow has two optional inputs:

- **bump**: `auto` (default) uses the pending changesets. Choose `patch`, `minor` or `major` to cut that bump without a changeset file.
- **promote**: `true` (default) fast-forwards `main`. Set to `false` to leave the promotion for later.

The plugin needs no tag. The version in `plugin.json` becomes live when the release commit lands on `main`.

### Manual fallback

The `release-extension.yml` and `release-cli.yml` workflows still run on a human-pushed tag, and their `workflow_dispatch` runs validate and package the artifact and upload it for review without publishing. To bump versions locally:

```sh
npm run changeset:version
```

The same checks run in CI on every pull request:

```sh
npm run lint
npm test
npm run typecheck:stories
npm run build-storybook
npm run cli:build
cd site && npm run check && npm run build
```

## Required repository setup

- The repository must be public, because the plugin and CLI install commands read from GitHub.
- The promo site is hosted on Vercel at <https://getbraniac.com> and deploys from the same repository through Vercel's Git integration.
- Branch protection on `dev` and `main` must allow `github-actions[bot]` to push the release commit, tags and promotion. If your protection rules block it, grant the Actions app a bypass or run the workflow with a token that can push.
- The Marketplace Trusted Publishing policy must allow `release-extension.yml`.

## Marketplace publishing

The release workflow uses Marketplace Trusted Publishing: GitHub Actions requests an OIDC token and `vsce` exchanges it for a short-lived Marketplace credential. No PAT or long-lived secret is stored. Global Azure DevOps PATs were retired on 1 December 2026.

Set this up once, before the first tag:

1. Create the `OliverKucharzewski` publisher at <https://marketplace.visualstudio.com/manage>.
2. Open the publisher and choose **Trusted Publishing → Create**.
3. Use these values:
   - **Policy name**: `Release workflow`
   - **Repository owner**: `oliverkuchies`
   - **Repository**: `braniac`
   - **Workflow**: `release-extension.yml`
   - **Environment**: leave empty
4. Publish the tag. The workflow has `id-token: write` and runs `vsce publish --oidc`.

If the policy is missing, the Marketplace step fails while the GitHub release still succeeds. Fix the policy and re-run the workflow; `--skip-duplicate` makes the retry safe.
