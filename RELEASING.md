# Releasing Braniac

Braniac ships three artifacts from one repository:

- the VS Code extension, published to the Marketplace and attached to a GitHub release
- the CLI browser sidebar, published as a `braniac-<version>.tar.gz` GitHub release
- the Claude Code plugin, served from `main` through the marketplace in this repository

They share one version. Bump it in all four places before tagging:

- `package.json`
- `package-lock.json` (run `npm version <version> --no-git-tag-version`)
- `cli/package.json`
- `claude-plugin/braniac/.claude-plugin/plugin.json`

Add the same version to `CHANGELOG.md`, with a `## <version> - YYYY-MM-DD` heading. The extension
release workflow refuses to publish without it.

## Dev builds

Every push to `dev` runs `.github/workflows/dev-build.yml`, which stamps the version with `-dev.<run number>` and updates the rolling `dev-latest` GitHub prerelease with three download assets:

- `braniac-dev.vsix` for trying the extension with `code --install-extension braniac-dev.vsix --force`
- `braniac-cli-dev.tar.gz` for trying the CLI bundle
- `braniac-plugin-dev.tar.gz` for trying the Claude Code plugin

Dev builds are marked prerelease and are never published to the VS Code Marketplace, never attached to a versioned release and never pushed to `main`. The installer ignores the `dev-latest` tag, so the live install commands keep using the latest release. Run the workflow with `workflow_dispatch` to rebuild the prerelease from a branch.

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

The repository must be public before the first release, because the plugin and CLI install commands
read from GitHub. The promo site is hosted on Vercel at <https://getbraniac.com> and deploys from the
same repository through Vercel's Git integration.

1. Commit and push the release changes to `main`.
2. Tag the extension and push the tag:

   ```sh
   git tag v0.1.0
   git push origin v0.1.0
   ```

   `.github/workflows/release-extension.yml` checks the tag against `package.json`, packages the
   extension, creates the GitHub release with `braniac.vsix` attached, and publishes to the
   Marketplace with Trusted Publishing.

3. Tag the CLI and push the tag:

   ```sh
   git tag cli-v0.1.0
   git push origin cli-v0.1.0
   ```

   `.github/workflows/release-cli.yml` checks the tag against `cli/package.json` and creates the CLI
   release with `braniac-0.1.0.tar.gz` attached.

The plugin needs no tag. It is installed from `main`, so the version in `plugin.json` changes as soon
as the commit is pushed.

## Marketplace publishing

The release workflow uses Marketplace Trusted Publishing: GitHub Actions requests an OIDC token and
`vsce` exchanges it for a short-lived Marketplace credential. No PAT or long-lived secret is stored.
Global Azure DevOps PATs were retired on 1 December 2026.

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

If the policy is missing, the Marketplace step fails while the GitHub release still succeeds. Fix the
policy and re-run the workflow; `--skip-duplicate` makes the retry safe.

## First launch: one commit

The public repository starts from a single commit so the history reads as a first release. Run this
once, after the release changes are ready:

```sh
git checkout --orphan release
git add -A
git commit -m "Braniac 0.1.0"
git branch -M release main
git push --force-with-lease origin main
```

This replaces the remote `main` history. Do it before publishing tags, then push the tags from step 2
and step 3 above.

Old commits can stay reachable through pull request refs and commit URLs even after the force push.
If the public repository must contain no trace of them, delete and recreate the repository instead,
then push the single commit to the new `main`.
