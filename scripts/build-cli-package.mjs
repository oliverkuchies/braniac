import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'cli');
const dist = path.join(cli, 'dist');

const pkg = JSON.parse(await fs.readFile(path.join(cli, 'package.json'), 'utf8'));
const version = pkg.version;

await fs.rm(dist, { recursive: true, force: true });
await fs.mkdir(path.join(dist, 'client'), { recursive: true });

await build({
  entryPoints: [path.join(cli, 'main.ts')],
  outfile: path.join(dist, 'main.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node26',
  sourcemap: false,
  logLevel: 'warning',
  define: { 'process.env.BRANIAC_VERSION': JSON.stringify(version) },
});

await build({
  entryPoints: [path.join(root, 'shared', 'browserApp.ts')],
  outfile: path.join(dist, 'client', 'guide.js'),
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'chrome110',
  sourcemap: false,
  logLevel: 'warning',
});

await fs.copyFile(
  path.join(root, 'node_modules', 'mermaid', 'dist', 'mermaid.min.js'),
  path.join(dist, 'client', 'mermaid.min.js'),
);

const tarball = path.join(root, `braniac-${version}.tar.gz`);
execFileSync('tar', [
  '-czf',
  tarball,
  '-C',
  cli,
  'bin',
  'dist',
  '-C',
  '..',
  'LICENSE',
  'ThirdPartyNotices.txt',
]);

const stat = await fs.stat(tarball);
console.log(`CLI package written to ${path.relative(root, tarball)} (${Math.round(stat.size / 1024)} kB)`);
