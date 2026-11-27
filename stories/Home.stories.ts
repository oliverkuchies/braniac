import type { Meta, StoryObj } from '@storybook/html-vite';
import { demoHistory, demoProfile, homeView, idleState, onboardingController, scene } from './support/demo';
import { guideFrame } from './support/frame';
import type { GuideScene } from './support/frame';
import { frameArgs, themeOf } from './support/meta';
import type { FrameArgs } from './support/meta';

type Args = FrameArgs & { scene: GuideScene };

const meta: Meta<Args> = {
  title: 'Guide/Home',
  ...frameArgs,
  argTypes: { ...frameArgs.argTypes, scene: { table: { disable: true } } },
  render: ({ scene: start, width, height }, { globals }) =>
    guideFrame(start, { theme: themeOf(globals), width, height }, onboardingController),
};

export default meta;

type Story = StoryObj<Args>;

export const TopicsAndHistory: Story = {
  name: 'Topics of interest and past sessions',
  args: { scene: scene(idleState, homeView(demoProfile)) },
};

export const AllProjects: Story = {
  name: 'Past sessions across all projects',
  args: { scene: { ...scene(idleState, homeView(demoProfile)), historyScope: 'all' } },
};

export const NothingInThisProject: Story = {
  name: 'Nothing in this project yet',
  args: { scene: scene(idleState, homeView(demoProfile), demoHistory.filter((session) => !session.isInProject)) },
};

export const PluginDisabled: Story = {
  name: 'Claude plugin turned off',
  args: { scene: { ...scene(idleState, homeView(demoProfile)), plugin: 'disabled' } },
};

export const PluginMissing: Story = {
  name: 'Claude plugin not installed',
  args: { scene: { ...scene(idleState, homeView(demoProfile)), plugin: 'missing' } },
};

export const NoTopics: Story = {
  name: 'No topics yet, no history',
  args: { scene: scene(idleState, homeView(undefined), []) },
};
