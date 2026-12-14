import { join } from 'node:path';

import { type BraniacFiles, demoTour, expect, test, type Tour } from '../support/harness';

const SESSION_DEMO = 'session-demo';
const TOUR_PAST_1 = 'tour-past-1';
const RETRY_FLAKY_UPLOADS = 'Retry flaky uploads';
const UPLOADS_FAIL_ON_FLAKY_HOTEL_WIFI = 'Uploads fail on flaky hotel wifi';
const SESSION_SRC = 'session-src';
const ADD_A_NEST_CONTROLLER = 'Add a Nest controller';
const SESSION_OTHER = 'session-other';
const TOUR_OTHER = 'tour-other';
const OUTSIDE_SERVICE_WORK = 'Outside service work';
const USERS_DEV_CODE_OTHER_SERVICE = '/Users/dev/code/other-service';
const WORK_IN_ANOTHER_REPO = 'Work in another repo';
const HISTORY_SESSION = '.history-session';
const UPLOADS_SERVICE = 'uploads-service';
const HISTORY_LINK = '.history-link';
const SCOPE_TOGGLE_BUTTON_ON = '.scope-toggle button.on';
const THIS_PROJECT = 'This project';
const SCOPE_TOGGLE_BUTTON = '.scope-toggle button';
const ALL_PROJECTS = 'All projects';
const HISTORY_EMPTY = '.history-empty';
const SESSION_SPLIT = 'session-split';
const A_SESSION_THAT_CD_D = "A session that cd'd";
const SRC_UPLOADS_RETRY_TS = 'src/uploads/retry.ts';
const WOULD_A_429_RETRY = 'Would a 429 retry?';
const CARD_STEP_H3 = '.card.step h3';
const RETRYPOLICY_AND_DEFAULTS = 'RetryPolicy and defaults';
const QA_ANSWER = '.qa .answer';

const MINUTE = 60_000;

function historyTour(
  files: BraniacFiles,
  sessionId: string,
  id: string,
  title: string,
  ageMs: number,
  overrides: Partial<Tour> = {},
): Tour {
  const tour = demoTour(files.paths.workspace, sessionId, {
    id,
    title,
    createdAt: Date.now() - ageMs,
    ...overrides,
  });
  files.writeHistoryTour(sessionId, tour);
  return tour;
}

function seedSession(files: BraniacFiles, sessionId: string, title: string, cwd: string, tours: Tour[]): void {
  files.writeSession(sessionId, {
    sessionId,
    cwd,
    title,
    startedAt: Math.min(...tours.map((tour) => tour.createdAt)) - 10 * MINUTE,
    updatedAt: Math.max(...tours.map((tour) => tour.createdAt)),
  });
}

test('lists this project by default, splits by folder, and switches to all projects', async ({ files, launch }) => {
  files.writeProfile();
  const demo = historyTour(files, SESSION_DEMO, TOUR_PAST_1, RETRY_FLAKY_UPLOADS, 3 * MINUTE);
  historyTour(files, SESSION_DEMO, 'tour-past-0', 'Upload progress events', 31 * MINUTE);
  seedSession(files, SESSION_DEMO, UPLOADS_FAIL_ON_FLAKY_HOTEL_WIFI, files.paths.workspace, [demo]);
  const src = historyTour(files, SESSION_SRC, 'tour-src', 'Controller validation', 20 * MINUTE, {
    cwd: join(files.paths.workspace, 'src'),
  });
  seedSession(files, SESSION_SRC, ADD_A_NEST_CONTROLLER, join(files.paths.workspace, 'src'), [src]);
  const other = historyTour(files, SESSION_OTHER, TOUR_OTHER, OUTSIDE_SERVICE_WORK, 10 * MINUTE, {
    cwd: USERS_DEV_CODE_OTHER_SERVICE,
  });
  seedSession(files, SESSION_OTHER, WORK_IN_ANOTHER_REPO, USERS_DEV_CODE_OTHER_SERVICE, [other]);

  const session = await launch();
  const frame = await session.openGuide(HISTORY_SESSION);

  await expect(frame.locator(HISTORY_SESSION)).toHaveCount(2);
  await expect(frame.locator(HISTORY_SESSION).first()).toContainText(UPLOADS_FAIL_ON_FLAKY_HOTEL_WIFI);
  await expect(frame.locator(HISTORY_SESSION).first()).toContainText('2 tours');
  await expect(frame.locator(HISTORY_SESSION).first()).toContainText(UPLOADS_SERVICE);
  await expect(frame.locator(HISTORY_SESSION).nth(1)).toContainText(ADD_A_NEST_CONTROLLER);
  await expect(frame.locator(HISTORY_SESSION).nth(1)).toContainText('src');
  await expect(
    frame.locator(HISTORY_LINK, { hasText: RETRY_FLAKY_UPLOADS }).locator('[title="6 steps"]'),
  ).toBeVisible();
  await expect(frame.locator(SCOPE_TOGGLE_BUTTON_ON)).toHaveText(THIS_PROJECT);

  await frame.locator(SCOPE_TOGGLE_BUTTON, { hasText: ALL_PROJECTS }).click();
  await expect(frame.locator(HISTORY_SESSION)).toHaveCount(3);
  await expect(frame.locator(HISTORY_SESSION, { hasText: WORK_IN_ANOTHER_REPO })).toContainText('code/other-service');
  await expect(frame.locator(SCOPE_TOGGLE_BUTTON_ON)).toHaveText(ALL_PROJECTS);

  await frame.locator(SCOPE_TOGGLE_BUTTON, { hasText: THIS_PROJECT }).click();
  await expect(frame.locator(HISTORY_SESSION)).toHaveCount(2);
});

test('says how many sessions are under All projects when this one has none', async ({ files, launch }) => {
  files.writeProfile();
  const other = historyTour(files, SESSION_OTHER, TOUR_OTHER, OUTSIDE_SERVICE_WORK, 10 * MINUTE, {
    cwd: USERS_DEV_CODE_OTHER_SERVICE,
  });
  seedSession(files, SESSION_OTHER, WORK_IN_ANOTHER_REPO, USERS_DEV_CODE_OTHER_SERVICE, [other]);

  const session = await launch();
  const frame = await session.openGuide(HISTORY_EMPTY);

  await expect(frame.locator(HISTORY_EMPTY)).toContainText('No past tours for this project yet');
  await expect(frame.locator(HISTORY_EMPTY)).toContainText('1 session from other projects is under All projects');
  await frame.locator(SCOPE_TOGGLE_BUTTON, { hasText: ALL_PROJECTS }).click();
  await expect(frame.locator(HISTORY_SESSION)).toHaveCount(1);
  await expect(frame.locator(HISTORY_SESSION)).toContainText(WORK_IN_ANOTHER_REPO);
});

test('splits a session that changed folders into one card per cwd', async ({ files, launch }) => {
  files.writeProfile();
  const first = historyTour(files, SESSION_SPLIT, 'tour-a', 'Toured in the root', 5 * MINUTE);
  const second = historyTour(files, SESSION_SPLIT, 'tour-b', 'Toured in src', MINUTE, {
    cwd: join(files.paths.workspace, 'src'),
  });
  files.writeSession(SESSION_SPLIT, {
    sessionId: SESSION_SPLIT,
    cwd: files.paths.workspace,
    title: A_SESSION_THAT_CD_D,
    startedAt: first.createdAt - 10 * MINUTE,
    updatedAt: second.createdAt,
  });
  void first;

  const session = await launch();
  const frame = await session.openGuide(HISTORY_SESSION);

  await expect(frame.locator(HISTORY_SESSION)).toHaveCount(2);
  const cards = frame.locator(HISTORY_SESSION);
  await expect(cards.first()).toContainText(A_SESSION_THAT_CD_D);
  await expect(cards.first()).toContainText('src');
  await expect(cards.nth(1)).toContainText(A_SESSION_THAT_CD_D);
  await expect(cards.nth(1)).toContainText(UPLOADS_SERVICE);
  const keys = await cards.evaluateAll((elements) => elements.map((element) => element.getAttribute('data-key')));
  expect(new Set(keys).size).toBe(2);
});

test('replays a past tour with its saved questions, answers and a Replay badge', async ({ files, launch }) => {
  files.writeProfile();
  const past = historyTour(files, SESSION_DEMO, TOUR_PAST_1, RETRY_FLAKY_UPLOADS, 3 * MINUTE);
  seedSession(files, SESSION_DEMO, UPLOADS_FAIL_ON_FLAKY_HOTEL_WIFI, files.paths.workspace, [past]);
  files.json(`sessions/session-demo/history/${past.id}.qa.json`, [
    {
      id: 'q1',
      question: 'Why return await instead of just return?',
      answer: 'Without `await`, the promise rejects after the function has left the `try`.',
      file: join(files.paths.workspace, SRC_UPLOADS_RETRY_TS),
      line: 25,
    },
    {
      id: 'q2',
      question: WOULD_A_429_RETRY,
      file: join(files.paths.workspace, SRC_UPLOADS_RETRY_TS),
      line: 15,
      endLine: 17,
    },
  ]);

  const session = await launch();
  const frame = await session.openGuide(HISTORY_SESSION);
  await frame.locator(HISTORY_LINK, { hasText: RETRY_FLAKY_UPLOADS }).click();

  await expect(frame.locator('.badge')).toContainText('Replay');
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(RETRYPOLICY_AND_DEFAULTS);
  await expect(frame.locator('.qa h4')).toHaveText('Questions');
  await expect(frame.locator('.qa .exchange')).toHaveCount(2);
  await expect(frame.locator('.qa .question').first()).toContainText(WOULD_A_429_RETRY);
  await expect(frame.locator(QA_ANSWER).first()).toContainText('Still waiting');
  await expect(frame.locator(QA_ANSWER).nth(1)).toContainText('the promise rejects');
  await expect(frame.locator('.history-tours li.current .history-link')).toContainText(RETRY_FLAKY_UPLOADS);

  const position = await files.waitForJson(
    'sessions/session-demo/position.json',
    (value) => value.tourId === past.id && value.step === 1,
  );
  expect(position).toMatchObject({ tourId: past.id, step: 1, total: 6 });

  await frame.locator('.step-link').nth(1).click();
  await expect(frame.locator(CARD_STEP_H3)).toHaveText('withRetry loops with backoff');
  await expect(frame.locator('.badge')).toContainText('Replay');
});

test('quick pick lists only this project and replays the chosen tour', async ({ files, launch }) => {
  files.writeProfile();
  const demo = historyTour(files, SESSION_DEMO, TOUR_PAST_1, RETRY_FLAKY_UPLOADS, 3 * MINUTE);
  seedSession(files, SESSION_DEMO, UPLOADS_FAIL_ON_FLAKY_HOTEL_WIFI, files.paths.workspace, [demo]);
  const other = historyTour(files, SESSION_OTHER, TOUR_OTHER, OUTSIDE_SERVICE_WORK, 10 * MINUTE, {
    cwd: USERS_DEV_CODE_OTHER_SERVICE,
  });
  seedSession(files, SESSION_OTHER, WORK_IN_ANOTHER_REPO, USERS_DEV_CODE_OTHER_SERVICE, [other]);

  const session = await launch();
  const frame = await session.openGuide(HISTORY_SESSION);

  await session.runCommand('Braniac: Past Tours in This Project');
  const list = session.window.locator('.quick-input-list');
  await expect(list).toContainText('Uploads fail on flaky hotel wifi · uploads-service');
  await expect(list).toContainText(RETRY_FLAKY_UPLOADS);
  await expect(list).not.toContainText(WORK_IN_ANOTHER_REPO);

  await session.pick(RETRY_FLAKY_UPLOADS);
  await expect(frame.locator('.badge')).toContainText('Replay');
  await expect(frame.locator(CARD_STEP_H3)).toHaveText(RETRYPOLICY_AND_DEFAULTS);
});
