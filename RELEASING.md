# Releasing Braniac

Braniac ships three artifacts from one repository:

- the VS Code extension, published to the Marketplace and attached to a GitHub release
- the CLI browser sidebar, published as a `braniac-<version>.tar.gz` GitHub release
- the Claude Code plugin, served from `main` through the marketplace in this repository

All three share one version.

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

The workflow bumps the version across the extension, CLI and plugin, updates `CHANGELOG.md`, runs the release checks, publishes the extension and CLI releases, and promotes `dev` to `main` so the promo site and Claude Code plugin update. The plugin needs no tag.

The workflow has two optional inputs:

- **bump**: `auto` (default) uses the pending changesets. Choose `patch`, `minor` or `major` to cut that bump without a changeset file.
- **promote**: `true` (default) fast-forwards `main`. Set to `false` to leave the promotion for later.

### Manual alternative

Pushing a `v<version>` or `cli-v<version>` tag by hand still runs the matching release workflow. Running either release workflow manually validates and packages the artifact without publishing it.

To bump versions locally:

```sh
npm run changeset:version
```

## Dev builds

Every push to `dev` runs `.github/workflows/dev-build.yml`, which stamps the version with `-dev.<run number>` and updates the rolling `dev-latest` GitHub prerelease with three download assets:

- `braniac-dev.vsix` for trying the extension with `code --install-extension braniac-dev.vsix --force`
- `braniac-cli-dev.tar.gz` for trying the CLI bundle
- `braniac-plugin-dev.tar.gz` for trying the Claude Code plugin

Dev builds are marked prerelease and are never published to the VS Code Marketplace, never attached to a versioned release and never pushed to `main`. The installer ignores the `dev-latest` tag, so the live install commands keep using the latest release. Run the workflow with `workflow_dispatch` to rebuild the prerelease from a branch.

## Checks

The release workflow runs the same checks as CI:

```sh
npm run lint
npm test
npm run typecheck:stories
npm run build-storybook
npm run cli:build
cd site && npm run check && npm run build
```

## Required setup

- The repository must be public, because the plugin and CLI install commands read from GitHub.
- The promo site is hosted on Vercel at <https://getbraniac.com> and deploys from the same repository through Vercel's Git integration.
- A GitHub App with **Contents: Read and write** permission is installed on the repository and added to the ruleset bypass list for `dev` and `main`. Repository secrets `APP_ID` and `APP_PRIVATE_KEY` hold its App ID and `.pem` private key.
- The Marketplace Trusted Publishing policy must allow `release-extension.yml`.
- Marketplace publishing uses Trusted Publishing, so no Marketplace PAT or long-lived secret is stored. Global Azure DevOps PATs were retired on 1 December 2026.

To create the Marketplace policy:

1. Create the `OliverKucharzewski` publisher at <https://marketplace.visualstudio.com/manage>.
2. Open the publisher and choose **Trusted Publishing → Create**.
3. Use these values:
   - **Policy name**: `Release workflow`
   - **Repository owner**: `oliverkuchies`
   - **Repository**: `braniac`
   - **Workflow**: `release-extension.yml`
   - **Environment**: leave empty

If the policy is missing, the Marketplace step fails while the GitHub release still succeeds. Fix the policy and re-run the workflow; the retry is safe.
