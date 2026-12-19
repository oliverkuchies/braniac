# Releasing Braniac

Braniac ships three artifacts from one repository:

- the VS Code extension, published to the Marketplace and attached to a GitHub release
- the CLI browser sidebar, published as a `braniac-<version>.tar.gz` GitHub release
- the Claude Code plugin, served from `main` through the marketplace in this repository

All three share one version.

## Branches

- `main` is the integration and release branch. Feature and fix pull requests target `main`.
- Merging a pull request with pending changesets to `main` cuts and publishes a release automatically.
- `dev` can still be used for prerelease work. Pushing to `dev` runs `dev-build.yml` and updates the `dev-latest` prerelease only.

Keeping production on `main` means the promo site and the Claude Code plugin stay on released code.

## Recording a change

Each pull request that changes user-facing behaviour adds a changeset:

```sh
npm run changeset
```

`npm run new-change` is an alias. Pick the bump (`patch`, `minor` or `major`) and write a short summary. Commit the generated `.changeset/<name>.md` file with the change. For internal or docs-only changes, run `npx changeset add --empty`.

## Automatic releases

Merging a pull request with a changeset to `main` runs the **Release** workflow:

1. It runs `npm run changeset:version` to bump the version across the extension, CLI and Claude Code plugin and update `CHANGELOG.md`.
2. It runs the release checks and the promo site checks.
3. It commits `chore: release v<version>`, creates the `v<version>` and `cli-v<version>` tags, and pushes the commit and tags to `main`.
4. The tag pushes run `release-extension.yml` and `release-cli.yml`, which publish the Marketplace extension and the CLI GitHub release. The plugin needs no tag.

The release commit is ignored by the Release workflow, so pushing it does not start another release. Empty changesets do not bump the version, so a merge with only empty changesets exits without releasing. A push with no pending changesets also exits without releasing.

### Re-running a release

If publishing fails after the release commit and tags have been pushed, re-run the failed `Release extension` or `Release CLI` workflow for that tag. Running either workflow manually validates and packages the artifact without publishing it. Pushing a `v<version>` or `cli-v<version>` tag by hand also runs the matching release workflow.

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
