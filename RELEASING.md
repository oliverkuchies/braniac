# Releasing Braniac

Braniac ships three artifacts from one repository:

- the VS Code extension, published to the Marketplace and attached to a GitHub release
- the CLI browser sidebar, published as a `braniac-<version>.tar.gz` GitHub release
- the Claude Code plugin, served from `main` through the marketplace in this repository

## Branches

- `dev` is the integration and release branch. Feature and fix pull requests target `dev`, and unreleased changes build up there.
- `main` is a stable mirror of the latest release. Do not target it with feature pull requests. Promote `dev` to `main` after cutting a release.

Keeping production on `main` means the promo site and the Claude Code plugin stay on released code while work continues on `dev`.

## Version

All three artifacts share one version. Bump it in all four places before tagging:

- `package.json`
- `package-lock.json` (run `npm version <version> --no-git-tag-version`)
- `cli/package.json`
- `claude-plugin/braniac/.claude-plugin/plugin.json`

Add the same version to `CHANGELOG.md`, with a `## <version> - YYYY-MM-DD` heading. The extension release workflow refuses to publish without it. Commit and push the version bump and changelog to `dev`.

## Checks

Run the full set before tagging. CI runs the same checks on every pull request.

```sh
npm test
npm run typecheck:stories
npm run build-storybook
npm run cli:build
cd site && npm run check && npm run build
```

## Publish

The repository must be public before the first release, because the plugin and CLI install commands read from GitHub. The promo site is hosted on Vercel at <https://getbraniac.com> and deploys from the same repository through Vercel's Git integration.

1. Commit and push the release changes to `dev`.
2. Tag the extension and push the tag:

   ```sh
   git tag v0.1.0
   git push origin v0.1.0
   ```

   `.github/workflows/release-extension.yml` checks the tag against `package.json`, packages the extension, creates the GitHub release with `braniac.vsix` attached, and publishes to the Marketplace with Trusted Publishing.

3. Tag the CLI and push the tag:

   ```sh
   git tag cli-v0.1.0
   git push origin cli-v0.1.0
   ```

   `.github/workflows/release-cli.yml` checks the tag against `cli/package.json` and creates the CLI release with `braniac-0.1.0.tar.gz` attached.

4. Promote `dev` to `main` so the stable mirror matches the release:

   ```sh
   git switch main
   git merge --ff-only dev
   git push origin main
   ```

   Vercel deploys the promo site from `main`, and the Claude Code plugin is installed from `main`, so both pick up the release after this push.

The plugin needs no tag. The version in `plugin.json` becomes live when the release commit is promoted to `main` in step 4.

Both release workflows also accept a manual `workflow_dispatch` run. A manual run validates and packages the artifact and uploads it for review; only a tag push creates a GitHub release or publishes to the Marketplace.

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
