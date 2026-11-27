import type { Meta, StoryObj } from '@storybook/html-vite';
import { demoExchanges, pendingExchange, scene, tourController, tourState } from './support/demo';
import { guideFrame } from './support/frame';
import type { GuideScene } from './support/frame';
import { frameArgs, themeOf } from './support/meta';
import type { FrameArgs } from './support/meta';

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

export const Overview: Story = {
  name: 'First step with overview',
  args: { scene: scene(tourState(0)) },
};

export const UnderTheHood: Story = {
  name: 'Under the hood and a note',
  args: { scene: scene(tourState(1)) },
};

export const Complexity: Story = {
  name: 'Complexity callout',
  args: { scene: scene(tourState(3)) },
};

export const SectionBoundary: Story = {
  name: 'Next section',
  args: { scene: scene(tourState(4)) },
};

export const Questions: Story = {
  name: 'Questions and answers',
  args: { scene: scene(tourState(1, { exchanges: [...demoExchanges, pendingExchange] })), height: 1460 },
};

export const Replay: Story = {
  name: 'Replaying a past tour',
  args: { scene: scene(tourState(2, { isReplay: true, exchanges: demoExchanges })) },
};
