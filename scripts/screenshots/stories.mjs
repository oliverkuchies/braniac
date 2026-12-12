import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { serveDirectory } from './serve.mjs';

const repo = resolve(import.meta.dirname, '../..');
const staticDir = join(repo, 'storybook-static');
const outDir = resolve(process.argv[2] ?? join(repo, 'site/assets/store/stories'));
const themes = (process.argv[3] ?? 'dark,light').split(',');

const index = JSON.parse(readFileSync(join(staticDir, 'index.json'), 'utf8'));
const stories = Object.values(index.entries).filter((entry) => entry.type === 'story');

mkdirSync(outDir, { recursive: true });
const server = await serveDirectory(staticDir);
const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ deviceScaleFactor: 2, viewport: { width: 1400, height: 1100 } });
const problems = [];

for (const story of stories) {
  for (const theme of themes) {
    const page = await context.newPage();
    page.on('response', (response) => {
      if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) {
        problems.push(`${story.id} (${theme}): ${response.status()} ${response.url()}`);
      }
    });
    page.on('console', (message) => {
      if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
        problems.push(`${story.id} (${theme}): ${message.text()}`);
      }
    });
    page.on('pageerror', (error) => problems.push(`${story.id} (${theme}): ${error.message}`));
    await page.goto(`${server.url}/iframe.html?id=${story.id}&viewMode=story&globals=theme:${theme}`);
    const frameElement = page.locator('#storybook-root iframe').first();
    await frameElement.waitFor();
    const inner = page.frameLocator('#storybook-root iframe').first();
    if (story.id.includes('diagram-panel')) {
      await inner.locator('.mermaid-view svg').waitFor({ timeout: 15000 });
    } else {
      await inner
        .locator('#content > :not(.muted):visible, .plugin-cover:visible')
        .first()
        .waitFor({ timeout: 15000 });
    }
    await page.waitForTimeout(900);
    await frameElement.screenshot({ path: join(outDir, `${story.id}--${theme}.png`) });
    await page.close();
  }
}

await browser.close();
server.close();
console.log(`${stories.length} stories × ${themes.length} themes → ${outDir}`);
if (problems.length) {
  console.log(`Console errors:\n${problems.join('\n')}`);
  process.exitCode = 1;
}
