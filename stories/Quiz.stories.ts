import type { Meta, StoryObj } from '@storybook/html-vite';

import type { PointsView } from '../shared/pointsService';
import { pointsService } from '../shared/pointsService';
import {
  answeredOrderFlowActivity,
  answeredRecalls,
  clozeActivity,
  clozeOptionsActivity,
  costCheckActivity,
  demoPoints,
  demoProfile,
  demoRecalls,
  missedClozeActivity,
  orderFlowActivity,
  pendingWhatBreaksActivity,
  recallState,
  scene,
  staleWhatBreaksActivity,
  whatBreaksActivity,
} from './support/demo';
import type { GuideScene } from './support/frame';
import { frameDocument, guideFrame } from './support/frame';
import type { FrameArgs } from './support/meta';
import { frameArgs, themeOf } from './support/meta';

type Args = FrameArgs & { scene: GuideScene };

const meta: Meta<Args> = {
  title: 'Guide/Quiz',
  ...frameArgs,
  argTypes: { ...frameArgs.argTypes, scene: { table: { disable: true } } },
  render: ({ scene: start, width, height }, { globals }) =>
    guideFrame(start, { theme: themeOf(globals), width, height }),
};

export default meta;

type Story = StoryObj<Args>;

const REVEAL_MODEL = '[data-reveal-model]';
const completeBadges: PointsView['badges'] = ['first-light', 'clean-sweep', 'recovery'];

const quizState = recallState({ items: demoRecalls, goal: demoProfile.focus });
const quizScene = scene(quizState);

export const RecallQuestions: Story = {
  name: 'End-of-tour quiz',
  args: { scene: quizScene, height: 1640 },
};

const allAnsweredState = recallState({ items: answeredRecalls, goal: demoProfile.focus });
const allAnsweredScene = scene(allAnsweredState);

export const AllAnswered: Story = {
  name: 'All answers rated',
  args: { scene: allAnsweredScene, height: 1960 },
};

const coachFeedbackState = recallState({
  items: answeredRecalls,
  goal: demoProfile.focus,
  feedback: {
    pending: false,
    text: 'You explained the retry guard well. Revisit why `return await` matters and how `PUT` idempotency keeps retries safe.',
  },
});
const coachFeedbackScene = scene(coachFeedbackState);

export const CoachFeedback: Story = {
  name: 'Braniac feedback on the answers',
  args: { scene: coachFeedbackScene, height: 1960 },
};

const puzzlesState = recallState({
  activities: [orderFlowActivity, clozeActivity, costCheckActivity, whatBreaksActivity],
});
const puzzlesScene = scene(puzzlesState);

export const Puzzles: Story = {
  name: 'Puzzles before recall',
  args: { scene: puzzlesScene, height: 2360 },
};

const clozeChoicesState = recallState({ activities: [clozeOptionsActivity] });
const clozeChoicesScene = scene(clozeChoicesState);

export const ClozeChoices: Story = {
  name: 'Fill the gap with choices',
  args: { scene: clozeChoicesScene, height: 980 },
};

const checkingState = recallState({ activities: [pendingWhatBreaksActivity] });
const checkingScene = scene(checkingState);

export const CheckingAnswer: Story = {
  name: 'Claude checking an answer',
  args: { scene: checkingScene, height: 1020 },
};

const staleState = recallState({ activities: [staleWhatBreaksActivity] });
const staleScene = scene(staleState);

export const NoReplyYet: Story = {
  name: 'No reply yet, compare with model answer',
  args: { scene: staleScene, height: 1120 },
  play: async ({ canvasElement }) => {
    const document = await frameDocument(canvasElement, REVEAL_MODEL);
    (document.querySelector(REVEAL_MODEL) as HTMLElement).click();
  },
};

const answeredPuzzlesState = recallState({
  activities: [answeredOrderFlowActivity, missedClozeActivity],
});
const answeredPuzzlesScene = scene(answeredPuzzlesState);

export const AnsweredPuzzles: Story = {
  name: 'Answered puzzles and feedback',
  args: { scene: answeredPuzzlesScene, height: 1940 },
};

const completePoints: PointsView = {
  ...demoPoints,
  total: 32,
  quizzes: 4,
  badges: completeBadges,
  tier: pointsService.tierFor(32),
};

const completeState = recallState(
  {
    result: true,
    reward: {
      total: 32,
      quizzes: 4,
      badges: completeBadges,
      earned: 8,
      correct: 3,
      answered: 3,
      totalItems: 3,
      completed: true,
      skipped: false,
    },
  },
  completePoints,
);
const completeScene = scene(completeState);

export const QuizComplete: Story = {
  name: 'Quiz complete',
  args: { scene: completeScene, height: 760 },
};

const skippedState = recallState({
  result: true,
  reward: {
    total: 24,
    quizzes: 3,
    badges: [],
    earned: 0,
    correct: 0,
    answered: 0,
    totalItems: 3,
    completed: false,
    skipped: true,
  },
});
const skippedScene = scene(skippedState);

export const QuizSkipped: Story = {
  name: 'Quiz skipped',
  args: { scene: skippedScene, height: 760 },
};
