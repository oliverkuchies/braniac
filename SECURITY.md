# Security policy

## Supported versions

Security fixes land in the latest release of each part of Braniac:

- the VS Code extension, from the Marketplace or the latest GitHub release
- the CLI browser sidebar, from the latest `cli-v*` release
- the Claude Code plugin, from the marketplace in this repository

Older versions are not maintained. If you are on an older release, update before reporting.

## Reporting a vulnerability

Report privately through GitHub: open the **Security** tab of this repository and choose **Report a vulnerability**. If that option is not available, contact the maintainer [@oliverkuchies](https://github.com/oliverkuchies) directly on GitHub.

Please do not open a public issue for a security problem, and do not include exploit details, tokens, or private code in a public place.

A useful report includes:

- the part of Braniac affected (extension, CLI, plugin, or site) and its version
- the operating system and Node.js version
- steps to reproduce, or a proof of concept
- the impact you believe the issue has

## What to expect

This is a small project without a bug bounty. Reports are acknowledged on a best-effort basis, usually within a few days, and you will hear back once the issue is triaged and again when a fix ships. Please give a reasonable window for a fix before disclosing the issue publicly.

## Scope notes

Braniac reads and writes JSON under `~/.braniac/` and reads Claude Code session data. Anything that lets another local process, or a web page, read or write those files without permission is in scope.

The CLI server binds to `127.0.0.1` by default, checks the `Origin` header on POSTs, caps request bodies, and rejects unknown assets. Passing `--host 0.0.0.0` deliberately exposes the Tours sidebar and its Ask box to the network without authentication; that exposure is documented behaviour. Reports that bypass the localhost binding or the `Origin` check are in scope.

The promo site in `site/` is static and has no server-side code.
