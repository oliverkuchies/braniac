import { demoTour, expect, test } from '../support/harness';

test('a newer tour from the same Claude session replaces the playing one', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const first = demoTour(files.paths.workspace, 'session-demo', {
    id: 'tour-first-change',
    title: 'First change',
  });
  const frame = await session.startTour('session-demo', first);
  await expect(frame.locator('.intro h2')).toHaveText('First change');

  const second = demoTour(files.paths.workspace, 'session-demo', {
    id: 'tour-second-change',
    title: 'Second change',
  });
  files.writeTour('session-demo', second, { history: false });

  await expect(frame.locator('.intro h2')).toHaveText('Second change');
  await expect(frame.locator('.queue-notice')).toHaveCount(0);

  const other = demoTour(files.paths.workspace, 'session-other', {
    id: 'tour-other-session',
    title: 'Tour from another session',
  });
  files.writeTour('session-other', other, { history: false });

  await expect(frame.locator('.queue-notice')).toContainText('Tour from another session');
  await expect(frame.locator('.intro h2')).toHaveText('Second change');

  const separate = demoTour(files.paths.workspace, 'session-demo', {
    id: 'tour-separate-work',
    title: 'Separate work in the same session',
    continues: false,
  });
  files.writeTour('session-demo', separate, { history: false });

  await expect(frame.locator('.queue-notice')).toContainText('Separate work in the same session');
  await expect(frame.locator('.intro h2')).toHaveText('Second change');

  const continued = demoTour(files.paths.workspace, 'session-new', {
    id: 'tour-continued-work',
    title: 'Continuing from a new session',
    continues: true,
  });
  files.writeTour('session-new', continued, { history: false });

  await expect(frame.locator('.intro h2')).toHaveText('Continuing from a new session');
  await expect(frame.locator('.queue-notice')).toContainText('Separate work in the same session');
});
