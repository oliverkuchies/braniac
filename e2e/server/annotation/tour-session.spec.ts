import { demoTour, expect, test } from '../../support/serverHarness';

const SESSION_DEMO = 'session-demo';
const FIRST_CHANGE = 'First change';
const SECOND_CHANGE = 'Second change';
const QUEUE_NOTICE = '.queue-notice';
const SESSION_OTHER = 'session-other';
const TOUR_FROM_ANOTHER_SESSION = 'Tour from another session';
const SEPARATE_WORK_IN_THE_SAME_SESSION = 'Separate work in the same session';
const SESSION_NEW = 'session-new';
const CONTINUING_FROM_A_NEW_SESSION = 'Continuing from a new session';

test('a newer tour from the same Claude session replaces the playing one', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const first = demoTour(files.paths.workspace, SESSION_DEMO, {
    id: 'tour-first-change',
    title: FIRST_CHANGE,
  });
  const frame = await session.startTour(SESSION_DEMO, first);
  await expect(frame.locator('.intro h2')).toHaveText(FIRST_CHANGE);

  const second = demoTour(files.paths.workspace, SESSION_DEMO, {
    id: 'tour-second-change',
    title: SECOND_CHANGE,
  });
  files.writeTour(SESSION_DEMO, second, { history: false });

  await expect(frame.locator('.intro h2')).toHaveText(SECOND_CHANGE);
  await expect(frame.locator(QUEUE_NOTICE)).toHaveCount(0);

  const other = demoTour(files.paths.workspace, SESSION_OTHER, {
    id: 'tour-other-session',
    title: TOUR_FROM_ANOTHER_SESSION,
  });
  files.writeTour(SESSION_OTHER, other, { history: false });

  await expect(frame.locator(QUEUE_NOTICE)).toContainText(TOUR_FROM_ANOTHER_SESSION);
  await expect(frame.locator('.intro h2')).toHaveText(SECOND_CHANGE);

  const separate = demoTour(files.paths.workspace, SESSION_DEMO, {
    id: 'tour-separate-work',
    title: SEPARATE_WORK_IN_THE_SAME_SESSION,
    continues: false,
  });
  files.writeTour(SESSION_DEMO, separate, { history: false });

  await expect(frame.locator(QUEUE_NOTICE)).toContainText(SEPARATE_WORK_IN_THE_SAME_SESSION);
  await expect(frame.locator('.intro h2')).toHaveText(SECOND_CHANGE);

  const continued = demoTour(files.paths.workspace, SESSION_NEW, {
    id: 'tour-continued-work',
    title: CONTINUING_FROM_A_NEW_SESSION,
    continues: true,
  });
  files.writeTour(SESSION_NEW, continued, { history: false });

  await expect(frame.locator('.intro h2')).toHaveText(CONTINUING_FROM_A_NEW_SESSION);
  await expect(frame.locator(QUEUE_NOTICE)).toContainText(SEPARATE_WORK_IN_THE_SAME_SESSION);
});
