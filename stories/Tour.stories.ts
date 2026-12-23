import type { Meta, StoryObj } from '@storybook/html-vite';

import type { DiffLine } from '../shared/protocol';
import {
  demoExchanges,
  demoRecalls,
  pendingExchange,
  scene,
  staleExchange,
  tourController,
  tourState,
  updateExchange,
} from './support/demo';
import type { GuideScene } from './support/frame';
import { frameDocument, guideFrame } from './support/frame';
import type { FrameArgs } from './support/meta';
import { frameArgs, themeOf } from './support/meta';

type Args = FrameArgs & { scene: GuideScene };

const meta: Meta<Args> = {
  title: 'Guide/Tour',
  ...frameArgs,
  argTypes: { ...frameArgs.argTypes, scene: { table: { disable: true } } },
  render: ({ scene: start, width, height }, { globals }) =>
    guideFrame(start, { theme: themeOf(globals), width, height }, tourController),
};

export default meta;

type Story = StoryObj<Args>;

const DEMO_SESSION_ID = 'session-demo';
const BENEFIT_PANEL = '.callout.benefit';
const QUICK_CHECK = '.quick-check';

const overviewState = tourState(0);
const overviewScene = scene(overviewState);

export const Overview: Story = {
  name: 'First step with overview',
  args: { scene: overviewScene },
};

const benefitState = tourState(0, {
  benefit:
    'By the end you can explain why safe retries need backoff, an idempotent request, and a guard that stops permanent failures.',
});
const benefitScene = scene(benefitState);

export const Benefit: Story = {
  name: "Why it's worth it",
  args: { scene: benefitScene, height: 920 },
  play: async ({ canvasElement }) => {
    const document = await frameDocument(canvasElement, BENEFIT_PANEL);
    (document.querySelector(BENEFIT_PANEL) as HTMLDetailsElement).open = true;
  },
};

const underTheHoodState = tourState(1);
const underTheHoodScene = scene(underTheHoodState);

export const UnderTheHood: Story = {
  name: 'Under the hood and a note',
  args: { scene: underTheHoodScene },
};

const queuedState = tourState(2, {
  queued: [
    { id: 'tour-next', sessionId: DEMO_SESSION_ID, title: 'Upload progress events' },
    { id: 'tour-after', sessionId: DEMO_SESSION_ID, title: 'Handle 429 with Retry-After' },
  ],
});
const queuedScene = scene(queuedState);

export const QueuedTours: Story = {
  name: 'Tours queued next',
  args: { scene: queuedScene },
};

const FETCH_CALL = "const response = await fetch(`/api/uploads/${upload.id}`, { method: 'PUT', body });";

const diffLines: DiffLine[] = [
  { kind: 'context', text: 'export async function uploadDocument(upload: Upload, body: Blob): Promise<void> {' },
  { kind: 'del', text: `  ${FETCH_CALL}` },
  { kind: 'add', text: '  await withRetry(async () => {' },
  { kind: 'add', text: `    ${FETCH_CALL}` },
  { kind: 'add', text: '    if (!response.ok) {' },
  {
    kind: 'add',
    text: '      throw Object.assign(new Error(`Upload failed with ${response.status}`), { status: response.status });',
  },
  { kind: 'add', text: '    }' },
  { kind: 'add', text: '  });' },
  { kind: 'context', text: '}' },
];

const richStepState = tourState(2, {
  current: {
    diff: diffLines,
    why: 'This is the only place the HTTP status becomes an error the retry policy can inspect.',
    take: 'Turning the response into an error with `status` keeps one policy in charge of retries.',
    learn: '`Object.assign(new Error(…), { status })` adds a field without a custom error class.',
    watch: 'Only wrap an **idempotent** request like `PUT`. Retrying a creating `POST` can duplicate records.',
    remember: [
      '`fetch` resolves on 4xx and 5xx, so check `response.ok`',
      '`status` on the error is what `retryOn` reads',
    ],
  },
});
const richStepScene = scene(richStepState);

export const DiffAndCallouts: Story = {
  name: 'Diff, callouts and what to remember',
  args: { scene: richStepScene, height: 1460 },
};

const complexityState = tourState(3);
const complexityScene = scene(complexityState);

export const Complexity: Story = {
  name: 'Complexity callout',
  args: { scene: complexityScene },
};

const refreshingState = tourState(2, { refreshing: true });
const refreshingScene = scene(refreshingState);

export const Refreshing: Story = {
  name: 'Refreshing after an edit',
  args: { scene: refreshingScene },
};

const sectionBoundaryState = tourState(4);
const sectionBoundaryScene = scene(sectionBoundaryState);

export const SectionBoundary: Story = {
  name: 'Next section',
  args: { scene: sectionBoundaryScene },
};

const pendingRecall = demoRecalls[2];
const freshQuickCheck = { ...pendingRecall, feedback: undefined };
const quickCheckState = tourState(1, {
  current: { quickCheck: freshQuickCheck },
});
const quickCheckScene = scene(quickCheckState);

export const QuickCheck: Story = {
  name: 'Quick check on a step',
  args: { scene: quickCheckScene, height: 1160 },
  play: async ({ canvasElement }) => {
    const document = await frameDocument(canvasElement, QUICK_CHECK);
    (document.querySelector(QUICK_CHECK) as HTMLDetailsElement).open = true;
  },
};

const answeredQuickCheckState = tourState(1, {
  current: {
    quickCheck: {
      ...demoRecalls[0],
      id: 'quick-check',
      checked: true,
      lastRating: 'got-it',
    },
  },
});
const answeredQuickCheckScene = scene(answeredQuickCheckState);

export const QuickCheckAnswered: Story = {
  name: 'Quick check answered',
  args: { scene: answeredQuickCheckScene, height: 1240 },
};

const lastStepState = tourState(5, {
  question: 'What would you test next if jitter were added to the backoff?',
});
const lastStepScene = scene(lastStepState);

export const LastStep: Story = {
  name: 'Last step with food for thought',
  args: { scene: lastStepScene, height: 1040 },
};

const questionExchanges = [...demoExchanges, pendingExchange];
const questionsState = tourState(1, { exchanges: questionExchanges });
const questionsScene = scene(questionsState);

export const Questions: Story = {
  name: 'Questions and answers',
  args: { scene: questionsScene, height: 1460 },
};

const waitingState = tourState(1, {
  exchanges: [...demoExchanges, pendingExchange, staleExchange, updateExchange],
});
const waitingScene = scene(waitingState);

export const QuestionUpdates: Story = {
  name: 'Question waiting on Claude and an update',
  args: { scene: waitingScene, height: 1760 },
};

const extraExchanges = Array.from({ length: 5 }, (_, index) => ({
  id: `q-extra-${index + 1}`,
  question: `Question ${index + 3} about the retry backoff?`,
  answer: `Answer ${index + 3}: the delay doubles each attempt.`,
  file: 'src/uploads/retry.ts',
  line: 31,
  isPending: false,
  isStale: false,
}));
const manyExchanges = [...demoExchanges, ...extraExchanges];
const paginatedQuestionsState = tourState(1, { exchanges: manyExchanges });
const paginatedQuestionsScene = scene(paginatedQuestionsState);

export const PaginatedQuestions: Story = {
  name: 'Questions with pagination',
  args: { scene: paginatedQuestionsScene, height: 1460 },
};

const replayState = tourState(2, { isReplay: true, exchanges: demoExchanges });
const replayScene = scene(replayState);

export const Replay: Story = {
  name: 'Replaying a past tour',
  args: { scene: replayScene },
};
