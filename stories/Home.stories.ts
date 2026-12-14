import type { Meta, StoryObj } from '@storybook/html-vite';

import { demoHistory, demoProfile, homeView, idleState, onboardingController, scene } from './support/demo';
import type { GuideScene } from './support/frame';
import { guideFrame } from './support/frame';
import type { FrameArgs } from './support/meta';
import { frameArgs, themeOf } from './support/meta';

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

const idleView = homeView(demoProfile);
const idleHome = scene(idleState, idleView);
const scopedHome: GuideScene = { ...idleHome, historyScope: 'all' };

export const TopicsAndHistory: Story = {
  name: 'Home with past sessions',
  args: { scene: idleHome },
};

export const AllProjects: Story = {
  name: 'Past sessions across all projects',
  args: { scene: scopedHome },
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

const paginatedHome = scene(idleState, idleView, manyHistory);
const paginatedScene: GuideScene = { ...paginatedHome, historyScope: 'all' };

export const PaginatedHistory: Story = {
  name: 'Past sessions with pagination',
  args: { scene: paginatedScene },
};

const otherProjectHistory = demoHistory.filter((session) => !session.isInProject);
const emptyHome = scene(idleState, idleView, otherProjectHistory);

export const NothingInThisProject: Story = {
  name: 'Nothing in this project yet',
  args: { scene: emptyHome },
};

const disabledScene: GuideScene = { ...idleHome, plugin: 'disabled' };

export const PluginDisabled: Story = {
  name: 'Claude plugin turned off',
  args: { scene: disabledScene },
};

const missingScene: GuideScene = { ...idleHome, plugin: 'missing' };

export const PluginMissing: Story = {
  name: 'Claude plugin not installed',
  args: { scene: missingScene },
};

const noTopicsView = homeView(undefined);
const noTopicsScene = scene(idleState, noTopicsView, []);

export const NoTopics: Story = {
  name: 'No past sessions',
  args: { scene: noTopicsScene },
};
