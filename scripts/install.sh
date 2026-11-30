#!/usr/bin/env bash
set -euo pipefail

REPO="${BRANIAC_REPO:-oliverkuchies/braniac}"
VERSION="${BRANIAC_VERSION:-}"
INSTALL_ROOT="${BRANIAC_INSTALL_DIR:-$HOME/.braniac/cli}"
BIN_DIR="${BRANIAC_BIN_DIR:-}"

say() { printf '\033[1;34mBraniac\033[0m %s\n' "$*"; }
die() { printf '\033[1;31mBraniac\033[0m %s\n' "$*" >&2; exit 1; }

command -v curl >/dev/null 2>&1 || die 'curl is required. Install curl and retry.'
command -v tar >/dev/null 2>&1 || die 'tar is required. Install tar and retry.'
command -v node >/dev/null 2>&1 || die 'Node.js 26 or newer is required. Install Node.js from https://nodejs.org and retry.'

NODE_MAJOR_REQUIRED=26
node_major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || true)"
if [[ -z "$node_major" || "$node_major" -lt "$NODE_MAJOR_REQUIRED" ]]; then
  die "Node.js ${NODE_MAJOR_REQUIRED} or newer is required (found $(node -v 2>/dev/null || echo 'an unknown version')). Update Node.js from https://nodejs.org and retry."
fi

if [[ -z "$VERSION" ]]; then
  say 'Finding the latest Braniac CLI release…'
  latest="$(curl -fsSL "https://api.github.com/repos/$REPO/releases?per_page=100" 2>/dev/null || true)"
  VERSION="$(printf '%s' "$latest" | grep -o '"tag_name": *"cli-v[^"]*"' | head -n 1 | sed 's/.*cli-v//; s/"$//')"
  [[ -n "$VERSION" ]] || die 'Could not find a Braniac CLI release. Set BRANIAC_VERSION to pin one.'
fi

tarball="braniac-${VERSION}.tar.gz"
url="https://github.com/$REPO/releases/download/cli-v${VERSION}/${tarball}"

say "Installing Braniac CLI ${VERSION} to ${INSTALL_ROOT}"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

curl -fsSL "$url" -o "$tmp/$tarball" || die "Could not download $url"

mkdir -p "$INSTALL_ROOT"
rm -rf "$INSTALL_ROOT/bin" "$INSTALL_ROOT/dist"
tar -xzf "$tmp/$tarball" -C "$INSTALL_ROOT"
chmod +x "$INSTALL_ROOT/bin/braniac.cjs"

if [[ -z "$BIN_DIR" ]]; then
  if [[ -d "$HOME/.local/bin" ]] || [[ ":$PATH:" == *":$HOME/.local/bin:"* ]]; then
    BIN_DIR="$HOME/.local/bin"
  else
    BIN_DIR="$HOME/.braniac/bin"
  fi
fi
mkdir -p "$BIN_DIR"
ln -sfn "$INSTALL_ROOT/bin/braniac.cjs" "$BIN_DIR/braniac"

say 'Installed.'
if [[ ":$PATH:" != *":$BIN_DIR:"* ]]; then
  printf '\n\033[1;33mNote\033[0m: %s is not on your PATH. Add it, then run:\n' "$BIN_DIR"
  printf '  export PATH="%s:$PATH"\n' "$BIN_DIR"
  printf '  braniac <project-folder>\n'
else
  say "Run it with:  braniac <project-folder>"
fi
