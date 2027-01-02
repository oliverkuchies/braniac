import { cp, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'shared', 'engine');
const target = path.join(root, 'claude-plugin', 'braniac', 'engine');
const check = process.argv.includes('--check');

async function listFiles(dir) {
  try {
    return (await readdir(dir)).sort();
  } catch {
    return [];
  }
}

async function sameContent(a, b) {
  try {
    const [contentA, contentB] = await Promise.all([readFile(a), readFile(b)]);
    return contentA.equals(contentB);
  } catch {
    return false;
  }
}

async function inSync() {
  const [sourceFiles, targetFiles] = await Promise.all([listFiles(source), listFiles(target)]);
  if (sourceFiles.length !== targetFiles.length) {
    return false;
  }
  for (let i = 0; i < sourceFiles.length; i += 1) {
    if (sourceFiles[i] !== targetFiles[i]) {
      return false;
    }
  }
  for (const name of sourceFiles) {
    if (!(await sameContent(path.join(source, name), path.join(target, name)))) {
      return false;
    }
  }
  return true;
}

if (check) {
  if (await inSync()) {
    console.log('shared/engine is in sync with claude-plugin/braniac/engine');
  } else {
    console.error('shared/engine and claude-plugin/braniac/engine are out of sync. Run: npm run sync:engine');
    process.exitCode = 1;
  }
} else {
  await rm(target, { recursive: true, force: true });
  await cp(source, target, { recursive: true });
  console.log('Synced shared/engine -> claude-plugin/braniac/engine');
}
