import { build } from 'esbuild';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const resources = process.env.BRANIAC_INTELLIJ_WEB ?? path.join(root, 'intellij', 'build', 'web');
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'braniac-intellij-'));

async function main() {
  await fs.mkdir(resources, { recursive: true });

  await build({
    entryPoints: [path.join(root, 'shared', 'intellij', 'app.ts')],
    outfile: path.join(resources, 'guide.js'),
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'chrome110',
    sourcemap: false,
    logLevel: 'warning',
  });

  const pageBundle = path.join(temp, 'page.mjs');
  await build({
    entryPoints: [path.join(root, 'shared', 'intellij', 'page.ts')],
    outfile: pageBundle,
    bundle: true,
    platform: 'node',
    format: 'esm',
    logLevel: 'warning',
  });
  const page = await import(`${pathToFileURL(pageBundle).href}?v=${Date.now()}`);
  await fs.writeFile(path.join(resources, 'guide.html'), `${page.guideTemplate()}\n`);

  await fs.copyFile(
    path.join(root, 'node_modules', 'mermaid', 'dist', 'mermaid.min.js'),
    path.join(resources, 'mermaid.min.js'),
  );

  const sizes = await Promise.all(
    ['guide.js', 'guide.html', 'mermaid.min.js'].map(async (name) => {
      const stat = await fs.stat(path.join(resources, name));
      return `${name} ${Math.round(stat.size / 1024)} kB`;
    }),
  );
  console.log(`IntelliJ web assets written to ${path.relative(root, resources)}`);
  for (const line of sizes) {
    console.log(`  ${line}`);
  }
}

try {
  await main();
} finally {
  await fs.rm(temp, { recursive: true, force: true });
}
