import type { Meta, StoryObj } from '@storybook/html-vite';

import type { PointsView } from '../shared/pointsService';
import { pointsService } from '../shared/pointsService';
import {
  answeredOrderFlowActivity,
  answeredRecalls,
  answeredSqlBuildActivity,
  clozeActivity,
  clozeOptionsActivity,
  costCheckActivity,
  demoPoints,
  demoProfile,
  demoRecalls,
  missedClozeActivity,
  orderFlowActivity,
  pendingSqlBuildActivity,
  pendingWhatBreaksActivity,
  recallState,
  scene,
  sqlBuildActivity,
  sqlBuildFreeActivity,
  sqlBuildLockActivity,
  sqlBuildOptionsActivity,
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
const SQL_FREE_MODE = '[data-sql-mode="free"]';
const SQL_SELECT_KEYWORD = '[data-sql-step="0"] [data-sql-keyword="SELECT"]';
const SQL_CORRECT_OPTION = '[data-sql-term="SELECT"] [data-sql-option="u.name, MAX(o.created_at) AS recent"]';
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

const sqlBuildState = recallState({ activities: [sqlBuildActivity] });
const sqlBuildScene = scene(sqlBuildState);

export const SqlBuild: Story = {
  name: 'Build a query clause by clause',
  args: { scene: sqlBuildScene, height: 1280 },
};

export const SqlBuildCorrect: Story = {
  name: 'Correct clause locked in',
  args: { scene: sqlBuildScene, height: 1280 },
  play: async ({ canvasElement }) => {
    const document = await frameDocument(canvasElement, SQL_SELECT_KEYWORD);
    (document.querySelector(SQL_SELECT_KEYWORD) as HTMLElement).click();
    (document.querySelector(SQL_CORRECT_OPTION) as HTMLElement).click();
  },
};

const sqlBuildOptionsState = recallState({ activities: [sqlBuildOptionsActivity] });
const sqlBuildOptionsScene = scene(sqlBuildOptionsState);

export const SqlBuildChoices: Story = {
  name: 'Build a query with choices',
  args: { scene: sqlBuildOptionsScene, height: 1420 },
};

const sqlBuildFreeState = recallState({ activities: [sqlBuildFreeActivity] });
const sqlBuildFreeScene = scene(sqlBuildFreeState);

export const SqlBuildFree: Story = {
  name: 'Build a query in a free editor',
  args: { scene: sqlBuildFreeScene, height: 1120 },
  play: async ({ canvasElement }) => {
    const document = await frameDocument(canvasElement, SQL_FREE_MODE);
    (document.querySelector(SQL_FREE_MODE) as HTMLElement).click();
  },
};

const sqlBuildLockState = recallState({ activities: [sqlBuildLockActivity] });
const sqlBuildLockScene = scene(sqlBuildLockState);

export const SqlBuildLock: Story = {
  name: 'Build a PostgreSQL locking query',
  args: { scene: sqlBuildLockScene, height: 1280 },
};

const sqlBuildPendingState = recallState({ activities: [pendingSqlBuildActivity] });
const sqlBuildPendingScene = scene(sqlBuildPendingState);

export const SqlBuildChecking: Story = {
  name: 'Claude checking a query',
  args: { scene: sqlBuildPendingScene, height: 1120 },
  play: async ({ canvasElement }) => {
    const document = await frameDocument(canvasElement, SQL_FREE_MODE);
    (document.querySelector(SQL_FREE_MODE) as HTMLElement).click();
  },
};

const sqlBuildAnsweredState = recallState({ activities: [answeredSqlBuildActivity] });
const sqlBuildAnsweredScene = scene(sqlBuildAnsweredState);

export const SqlBuildAnswered: Story = {
  name: 'Query checked with the model query shown',
  args: { scene: sqlBuildAnsweredScene, height: 1240 },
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
