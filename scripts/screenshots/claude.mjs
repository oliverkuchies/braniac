import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const repo = resolve(import.meta.dirname, '../..');
const vscodeDir = resolve(process.argv[2] ?? join(repo, 'site/assets/store/vscode'));
const outDir = resolve(process.argv[3] ?? join(repo, 'site/assets/store/claude'));
const SHOTS = ['tour-overview', 'tour-under-the-hood', 'tour-complexity', 'onboarding', 'home'];
const ICON_SIZE = 1024;

mkdirSync(outDir, { recursive: true });
for (const shot of SHOTS) {
  const result = spawnSync('sips', ['-z', '800', '1280', join(vscodeDir, `vscode-${shot}.png`), '--out', join(outDir, `braniac-${shot}-1280x800.png`)], { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`sips failed for ${shot}: ${result.stderr}`);
  }
}

const svg = readFileSync(join(repo, 'media/icon.svg'), 'utf8');
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: ICON_SIZE, height: ICON_SIZE } });
await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">${svg.replace('<svg', `<svg width="${ICON_SIZE}" height="${ICON_SIZE}"`)}</body></html>`);
await page.locator('svg').first().screenshot({ path: join(outDir, `icon-${ICON_SIZE}.png`), omitBackground: true });
await browser.close();
console.log(`${SHOTS.length} screenshots and an icon → ${outDir}`);
