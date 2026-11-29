import { build } from 'esbuild';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'out', 'cli', 'client');

await fs.mkdir(out, { recursive: true });

await build({
  entryPoints: [path.join(root, 'shared', 'browserApp.ts')],
  outfile: path.join(out, 'guide.js'),
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'chrome110',
  sourcemap: false,
  logLevel: 'warning',
});

await fs.copyFile(
  path.join(root, 'node_modules', 'mermaid', 'dist', 'mermaid.min.js'),
  path.join(out, 'mermaid.min.js'),
);

const sizes = await Promise.all(
  ['guide.js', 'mermaid.min.js'].map(async (name) => {
    const stat = await fs.stat(path.join(out, name));
    return `${name} ${Math.round(stat.size / 1024)} kB`;
  }),
);
console.log(`CLI web assets written to ${path.relative(root, out)}`);
for (const line of sizes) {
  console.log(`  ${line}`);
}
