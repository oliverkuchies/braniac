// Syncs the shared Braniac version after `changeset version` updates the root package.
// Updates package-lock.json, cli/package.json, the Claude Code plugin manifest and dates
// the new CHANGELOG.md heading.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const releaseDate = new Date().toISOString().slice(0, 10);

function readJson(relativePath) {
  return JSON.parse(readFileSync(path.join(root, relativePath), 'utf8'));
}

function writeJson(relativePath, value) {
  writeFileSync(path.join(root, relativePath), `${JSON.stringify(value, null, 2)}\n`);
}

const version = readJson('package.json').version;

for (const manifest of [
  'cli/package.json',
  'claude-plugin/braniac/.claude-plugin/plugin.json',
  'opencode-plugin/braniac/package.json',
]) {
  const json = readJson(manifest);
  json.version = version;
  writeJson(manifest, json);
}

const lock = readJson('package-lock.json');
lock.version = version;
if (lock.packages?.['']) lock.packages[''].version = version;
writeJson('package-lock.json', lock);

const changelogPath = path.join(root, 'CHANGELOG.md');
let changelog = readFileSync(changelogPath, 'utf8');
const heading = new RegExp(`^## ${version.replaceAll('.', '\\.')}$`, 'm');
changelog = changelog.replace(heading, `## ${version} - ${releaseDate}`);
writeFileSync(changelogPath, changelog);

console.log(`Synced Braniac ${version} across the release manifests and dated CHANGELOG.md.`);
