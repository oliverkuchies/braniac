import { type BraniacFiles, demoTour, expect, type Session, test, type Tour } from '../support/harness';

const SESSION_DEMO = 'session-demo';
const ORDER_ITEM = '.order-item';
const WHERE_IS_THE_UPLOAD_GUARDED = 'Where is the upload guarded?';
const IN_UPLOADDOCUMENT = 'In uploadDocument.';
const TAB_ACTIVE = '.tab.active';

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
  const tour = demoTour(files.paths.workspace, SESSION_DEMO, overrides);
  const frame = await session.startTour(SESSION_DEMO, tour);
  const finish = frame.locator('.nav button.primary');
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }
  await expect(frame.locator('.recall')).toBeVisible();
  return { session, frame, tour };
}

function parseAnswer(raw: string | null): string[] {
  if (raw === null) {
    return [];
  }
  return raw.split(',');
}

async function solveOrder(frame: import('playwright/test').Frame) {
  const flow = frame.locator('.activity-item[data-kind="order-flow"]');
  const rawAnswer = await flow.getAttribute('data-answer');
  const answer = parseAnswer(rawAnswer);
  for (let target = 0; target < answer.length; target++) {
    for (;;) {
      const ids = await flow
        .locator(ORDER_ITEM)
        .evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.nodeId));
      const index = ids.indexOf(answer[target]);
      if (index === target) {
        break;
      }
      await flow.locator(ORDER_ITEM).nth(index).locator('[data-order-up]').click();
    }
  }
  await flow.locator('[data-activity-check]').click();
  return flow;
}

test('a recall answer links back to the step in the editor', async ({ files, launch }) => {
  const { session, frame } = await openRecall(files, launch, {
    recall: [{ question: WHERE_IS_THE_UPLOAD_GUARDED, answer: IN_UPLOADDOCUMENT, step: 3 }],
  });

  const link = frame.locator('.recall-item .recall-step');
  await expect(link).toHaveText('← Back to step 4');
  await link.click();

  await expect(session.window.locator(TAB_ACTIVE, { hasText: 'pending.ts' })).toBeVisible({
    timeout: 20_000,
  });
});

test('an answered activity still links back to its step', async ({ files, launch }) => {
  const { session, frame } = await openRecall(files, launch, {
    activities: [ACTIVITY],
    recall: [{ question: WHERE_IS_THE_UPLOAD_GUARDED, answer: IN_UPLOADDOCUMENT, step: 3 }],
  });

  const flow = await solveOrder(frame);
  await expect(flow).toHaveAttribute('data-rated', 'true');

  const link = flow.locator('.recall-step');
  await expect(link).toBeEnabled();
  await link.click();

  await expect(session.window.locator(TAB_ACTIVE, { hasText: 'upload.ts' })).toBeVisible({
    timeout: 20_000,
  });
});
