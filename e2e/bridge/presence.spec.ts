import { readFileSync } from 'node:fs';

import { demoTour, expect, test } from '../support/harness';

const SESSION_DEMO = 'session-demo';
const CARD_STEP = '.card.step';
const SESSIONS_SESSION_DEMO_POSITION_JSON = 'sessions/session-demo/position.json';
const USERS_DEV_CODE_OTHER_SERVICE = '/Users/dev/code/other-service';
const SESSION_FOREIGN = 'session-foreign';

test('writes a presence heartbeat for the workspace', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const file = await session.waitForWindowFile();
  const beat = JSON.parse(readFileSync(file, 'utf8'));
  expect(beat.folders).toEqual([files.paths.workspace]);
  expect(Date.now() - beat.at).toBeLessThan(60_000);
  expect(file).toMatch(/windows[/\\][\w-]+\.json$/);
});

test('ignores a stale tour and still plays a fresh one afterwards', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.openGuide('.empty');

  const stale = demoTour(files.paths.workspace, SESSION_DEMO, {
    id: 'tour-stale',
    createdAt: Date.now() - 11 * 60_000,
  });
  files.writeTour(SESSION_DEMO, stale);
  await session.window.waitForTimeout(3000);

  await expect(frame.locator(CARD_STEP)).toHaveCount(0);
  expect(files.exists(SESSIONS_SESSION_DEMO_POSITION_JSON)).toBe(false);

  const fresh = demoTour(files.paths.workspace, SESSION_DEMO, { id: 'tour-fresh' });
  files.writeTour(SESSION_DEMO, fresh);
  await expect(frame.locator('.card.step h3')).toHaveText('RetryPolicy and defaults');
  const position = await files.waitForJson(SESSIONS_SESSION_DEMO_POSITION_JSON, (value) => value.tourId === fresh.id);
  expect(position.step).toBe(1);
});

test('ignores a tour whose files are outside this workspace', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const frame = await session.openGuide('.empty');

  const foreign = demoTour(USERS_DEV_CODE_OTHER_SERVICE, SESSION_FOREIGN, {
    id: 'tour-foreign',
    cwd: USERS_DEV_CODE_OTHER_SERVICE,
    steps: [
      {
        file: '/Users/dev/code/other-service/src/index.ts',
        line: 1,
        code: 'export const other = true;',
        what: 'Code in another project.',
      },
    ],
  });
  files.writeTour(SESSION_FOREIGN, foreign);
  await session.window.waitForTimeout(3000);

  await expect(frame.locator(CARD_STEP)).toHaveCount(0);
  await expect(session.window.locator('.tab', { hasText: 'index.ts' })).toHaveCount(0);
  expect(files.exists('sessions/session-foreign/position.json')).toBe(false);
});
