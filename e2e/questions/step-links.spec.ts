import { demoTour, expect, test, type BraniacFiles, type Session, type Tour } from '../support/harness';

const ACTIVITY = {
  id: 'flow',
  kind: 'order-flow',
  prompt: 'Put the retry flow back in order.',
  explain: 'The guard runs before the write, so validate first.',
  concept: 'retry flow',
  step: 2,
  payload: {
    nodes: [
      { id: 'a', label: 'validate' },
      { id: 'b', label: 'retry' },
      { id: 'c', label: 'throw' },
    ],
    edges: [
      ['a', 'b'],
      ['b', 'c'],
    ],
    answer: ['a', 'b', 'c'],
  },
};

async function openRecall(files: BraniacFiles, launch: () => Promise<Session>, overrides: Partial<Tour>) {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, 'session-demo', overrides);
  const frame = await session.startTour('session-demo', tour);
  const finish = frame.locator('.nav button.primary');
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }
  await expect(frame.locator('.recall')).toBeVisible();
  return { session, frame, tour };
}

async function solveOrder(frame: import('playwright/test').Frame) {
  const flow = frame.locator('.activity-item[data-kind="order-flow"]');
  const answer = (await flow.getAttribute('data-answer'))?.split(',') ?? [];
  for (let target = 0; target < answer.length; target++) {
    for (;;) {
      const ids = await flow.locator('.order-item').evaluateAll((items) =>
        items.map((item) => (item as HTMLElement).dataset.nodeId),
      );
      const index = ids.indexOf(answer[target]);
      if (index === target) {
        break;
      }
      await flow.locator('.order-item').nth(index).locator('[data-order-up]').click();
    }
  }
  await flow.locator('[data-activity-check]').click();
  return flow;
}

test('a recall answer links back to the step in the editor', async ({ files, launch }) => {
  const { session, frame } = await openRecall(files, launch, {
    recall: [{ question: 'Where is the upload guarded?', answer: 'In uploadDocument.', step: 3 }],
  });

  const link = frame.locator('.recall-item .recall-step');
  await expect(link).toHaveText('← Back to step 4');
  await link.click();

  await expect(session.window.locator('.tab.active', { hasText: 'pending.ts' })).toBeVisible({
    timeout: 20_000,
  });
});

test('an answered activity still links back to its step', async ({ files, launch }) => {
  const { session, frame } = await openRecall(files, launch, {
    activities: [ACTIVITY],
    recall: [{ question: 'Where is the upload guarded?', answer: 'In uploadDocument.', step: 3 }],
  });

  const flow = await solveOrder(frame);
  await expect(flow).toHaveAttribute('data-rated', 'true');

  const link = flow.locator('.recall-step');
  await expect(link).toBeEnabled();
  await link.click();

  await expect(session.window.locator('.tab.active', { hasText: 'upload.ts' })).toBeVisible({
    timeout: 20_000,
  });
});
