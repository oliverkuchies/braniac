import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const repo = resolve(dirname(new URL(import.meta.url).pathname), '..');
const output = join(repo, 'ThirdPartyNotices.txt');
const ROOT_PACKAGE = 'mermaid';
const LICENSE_FILE = /^(licen[cs]e|copying)(\.(md|txt|markdown))?$/i;
const NOTICE_FILE = /^notice(\.(md|txt))?$/i;

const MIT_TEMPLATE = (holder) => `MIT License

Copyright (c) ${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;

function findPackage(name, fromDir) {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', name, 'package.json');
    if (existsSync(candidate)) {
      return candidate;
    }
    if (dirname(dir) === dir) {
      return undefined;
    }
  }
}

function licenseId(manifest) {
  if (typeof manifest.license === 'string') {
    return manifest.license;
  }
  if (manifest.license?.type) {
    return manifest.license.type;
  }
  if (Array.isArray(manifest.licenses)) {
    return manifest.licenses.map((entry) => entry.type ?? entry).join(' OR ');
  }
  return undefined;
}

function personName(person) {
  if (!person) {
    return undefined;
  }
  return typeof person === 'string' ? person.replace(/\s*[<(].*$/, '').trim() : person.name;
}

function repositoryUrl(manifest) {
  const repository = typeof manifest.repository === 'string' ? manifest.repository : manifest.repository?.url;
  if (!repository) {
    return manifest.homepage;
  }
  return repository
    .replace(/^git\+/, '')
    .replace(/^git:\/\//, 'https://')
    .replace(/^github:/, 'https://github.com/')
    .replace(/\.git$/, '');
}

function readMatching(dir, pattern) {
  return readdirSync(dir)
    .filter((file) => pattern.test(file))
    .sort()
    .map((file) => readFileSync(join(dir, file), 'utf8').trim());
}

const packages = new Map();
const problems = [];

function visit(name, fromDir) {
  const manifestPath = findPackage(name, fromDir);
  if (!manifestPath) {
    problems.push(`${name}: not installed (needed by ${fromDir})`);
    return;
  }
  const dir = realpathSync(dirname(manifestPath));
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const key = `${manifest.name}@${manifest.version}`;
  if (packages.has(key)) {
    return;
  }
  const id = licenseId(manifest);
  let texts = readMatching(dir, LICENSE_FILE);
  if (texts.length === 0) {
    const holder = personName(manifest.author);
    if (id === 'MIT' && holder) {
      texts = [MIT_TEMPLATE(holder)];
    } else {
      problems.push(`${key}: no licence file, and licence "${id}" cannot be filled in from package.json`);
    }
  }
  packages.set(key, {
    name: manifest.name,
    version: manifest.version,
    license: id ?? 'See licence text',
    url: repositoryUrl(manifest),
    texts,
    notices: readMatching(dir, NOTICE_FILE),
  });
  for (const dependency of Object.keys(manifest.dependencies ?? {})) {
    visit(dependency, dir);
  }
}

visit(ROOT_PACKAGE, repo);

if (problems.length > 0) {
  console.error(`Could not build ThirdPartyNotices.txt:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}

const rule = '='.repeat(78);
const thin = '-'.repeat(78);
const entries = [...packages.values()]
  .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version, undefined, { numeric: true }))
  .map((entry) =>
    [
      rule,
      `${entry.name} ${entry.version}`,
      `License: ${entry.license}`,
      ...(entry.url ? [entry.url] : []),
      thin,
      ...entry.texts,
      ...entry.notices.flatMap((notice) => [thin, 'NOTICE', '', notice]),
    ].join('\n'),
  );

const mermaidVersion = [...packages.values()].find((entry) => entry.name === ROOT_PACKAGE)?.version;
const header = `THIRD-PARTY SOFTWARE NOTICES

Braniac ships media/mermaid.min.js, a bundle of Mermaid ${mermaidVersion} and the
open-source packages it depends on. Their licences and notices follow.
Versions are those installed next to Mermaid when this file was generated; the
bundle may contain other semver-compatible versions of the same packages.
`;

writeFileSync(output, `${header}\n${entries.join('\n\n')}\n`);
console.log(`Wrote ThirdPartyNotices.txt (${packages.size} packages)`);
