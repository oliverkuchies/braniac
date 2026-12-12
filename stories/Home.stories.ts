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
  name: 'Home with past sessions',
  args: { scene: scene(idleState, homeView(demoProfile)) },
};

export const AllProjects: Story = {
  name: 'Past sessions across all projects',
  args: { scene: { ...scene(idleState, homeView(demoProfile)), historyScope: 'all' } },
};

const manyHistory = Array.from({ length: 12 }, (_, index) => {
  const base = demoHistory[index % demoHistory.length];
  return {
    ...base,
    key: `${base.key}-${index}`,
    sessionId: `${base.sessionId}-${index}`,
    title: `${base.title} (${index + 1})`,
    updatedAt: base.updatedAt - index * 60_000,
  };
});

export const PaginatedHistory: Story = {
  name: 'Past sessions with pagination',
  args: { scene: { ...scene(idleState, homeView(demoProfile), manyHistory), historyScope: 'all' } },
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
  name: 'No past sessions',
  args: { scene: scene(idleState, homeView(undefined), []) },
};
