import type { Meta, StoryObj } from '@storybook/html-vite';

import { demoExchanges, pendingExchange, scene, tourController, tourState } from './support/demo';
import type { GuideScene } from './support/frame';
import { guideFrame } from './support/frame';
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

const overviewState = tourState(0);
const overviewScene = scene(overviewState);

export const Overview: Story = {
  name: 'First step with overview',
  args: { scene: overviewScene },
};

const underTheHoodState = tourState(1);
const underTheHoodScene = scene(underTheHoodState);

export const UnderTheHood: Story = {
  name: 'Under the hood and a note',
  args: { scene: underTheHoodScene },
};

const complexityState = tourState(3);
const complexityScene = scene(complexityState);

export const Complexity: Story = {
  name: 'Complexity callout',
  args: { scene: complexityScene },
};

const sectionBoundaryState = tourState(4);
const sectionBoundaryScene = scene(sectionBoundaryState);

export const SectionBoundary: Story = {
  name: 'Next section',
  args: { scene: sectionBoundaryScene },
};

const questionExchanges = [...demoExchanges, pendingExchange];
const questionsState = tourState(1, { exchanges: questionExchanges });
const questionsScene = scene(questionsState);

export const Questions: Story = {
  name: 'Questions and answers',
  args: { scene: questionsScene, height: 1460 },
};

const replayState = tourState(2, { isReplay: true, exchanges: demoExchanges });
const replayScene = scene(replayState);

export const Replay: Story = {
  name: 'Replaying a past tour',
  args: { scene: replayScene },
};
