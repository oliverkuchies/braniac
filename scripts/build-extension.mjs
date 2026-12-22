import { build, context } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const options = {
  entryPoints: [path.join(root, 'src', 'extension.ts')],
  outfile: path.join(root, 'out', 'extension.js'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['vscode'],
  define: {
    'process.env.BRANIAC_TELEMETRY_CONNECTION_STRING': JSON.stringify(
      process.env.BRANIAC_TELEMETRY_CONNECTION_STRING ?? '',
    ),
  },
  sourcemap: false,
  logLevel: 'warning',
};

if (process.argv.includes('--watch')) {
  const watcher = await context(options);
  await watcher.watch();
  console.log('Watching src/extension.ts and shared modules for the extension bundle');
} else {
  await build(options);
  console.log('Extension bundle written to out/extension.js');
}
