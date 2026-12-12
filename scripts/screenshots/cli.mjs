import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const repo = resolve(import.meta.dirname, '../..');
const outDir = resolve(process.argv[2] ?? join(repo, 'site/assets/store/cli'));
const themes = (process.argv[3] ?? 'dark,light').split(',');
const VIEWPORT = { width: 420, height: 900 };
const workspace = join(repo, 'fixtures/demo/uploads-service');
const demo = JSON.parse(readFileSync(join(repo, 'fixtures/demo/tour.json'), 'utf8'));

function seed(home) {
  const now = Date.now();
  const dir = join(home, 'sessions', 'session-demo');
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'session.json'),
    JSON.stringify({
      sessionId: 'session-demo',
      cwd: workspace,
      title: 'Uploads fail on flaky hotel wifi. Retry them with backoff and never send a finished file twice',
      startedAt: now - 60_000,
      updatedAt: now,
    }),
  );
  writeFileSync(
    join(dir, 'tour.json'),
    JSON.stringify({
      ...demo,
      id: 'tour-cli',
      sessionId: 'session-demo',
      cwd: workspace,
      createdAt: now,
      steps: demo.steps.map((step) => ({ ...step, file: join(workspace, step.file) })),
    }),
  );
}

function start(home, theme) {
  return new Promise((resolveStart, rejectStart) => {
    const child = spawn(
      process.execPath,
      [join(repo, 'out/cli/main.js'), workspace, '--no-open', '--theme', theme],
      { cwd: repo, env: { ...process.env, BRANIAC_HOME: home }, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let log = '';
    const timer = setTimeout(() => rejectStart(new Error(`the CLI did not start:\n${log}`)), 30_000);
    const onData = (chunk) => {
      log += chunk;
      const match = log.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (!match) return;
      clearTimeout(timer);
      resolveStart({ child, url: match[0] });
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', (chunk) => {
      log += chunk;
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      rejectStart(new Error(`the CLI exited with ${code}:\n${log}`));
    });
  });
}

mkdirSync(outDir, { recursive: true });
const home = mkdtempSync(join(tmpdir(), 'braniac-cli-shots-'));
seed(home);

const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const theme of themes) {
    const { child, url } = await start(home, theme);
    try {
      const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 2 });
      await page.goto(url, { waitUntil: 'networkidle' });
      await page.locator('.card.step').first().waitFor({ timeout: 20_000 });
      await page.waitForSelector('.mermaid-view svg', { timeout: 20_000 }).catch(() => undefined);
      await page.waitForTimeout(1200);
      await page.screenshot({ path: join(outDir, `cli-sidebar-${theme}.png`) });
      console.log(`captured cli-sidebar-${theme}.png`);
      await page.close();
    } finally {
      child.kill();
    }
  }
} finally {
  await browser.close();
  rmSync(home, { recursive: true, force: true });
}
