import type { Meta, StoryObj } from '@storybook/html-vite';

import { demoProfile, idleState, onboardingController, scene } from './support/demo';
import type { GuideScene } from './support/frame';
import { frameDocument, guideFrame } from './support/frame';
import type { FrameArgs } from './support/meta';
import { frameArgs, themeOf } from './support/meta';

type Args = FrameArgs & { scene: GuideScene };

const meta: Meta<Args> = {
  title: 'Guide/Onboarding',
  ...frameArgs,
  argTypes: { ...frameArgs.argTypes, scene: { table: { disable: true } } },
  render: ({ scene: start, width, height }, { globals }) =>
    guideFrame(start, { theme: themeOf(globals), width, height }, onboardingController),
};

export default meta;

type Story = StoryObj<Args>;

const firstRun = scene(
  idleState,
  { profile: undefined, isOnboarding: true, isEditing: false, offerTelemetry: true },
  [],
);
const ONBOARDING = '.onboarding';
const TELEMETRY = '[data-ob-telemetry]';

const click = (document: Document, selector: string) => (document.querySelector(selector) as HTMLElement).click();

export const PluginMissing: Story = {
  name: '0 · Claude plugin not installed',
  args: { scene: { ...firstRun, plugin: 'missing' } },
};

export const PluginDisabled: Story = {
  name: '0 · Claude plugin turned off',
  args: { scene: { ...firstRun, plugin: 'disabled' } },
};

export const PluginEnabled: Story = {
  name: '0 · Claude plugin on',
  args: { scene: firstRun },
};

export const Welcome: Story = {
  name: '1 · Experience level',
  args: { scene: firstRun },
  play: async ({ canvasElement }) => {
    const document = await frameDocument(canvasElement, ONBOARDING);
    click(document, '[data-ob-step="0"] [data-ob-nav="1"]');
  },
};

export const PickTopics: Story = {
  name: '2 · Topics of interest',
  args: { scene: firstRun },
  play: async ({ canvasElement }) => {
    const document = await frameDocument(canvasElement, ONBOARDING);
    click(document, '[data-ob-level="mid"]');
    click(document, '[data-ob-nav="2"]');
    for (const topic of ['types', 'async', 'testing', 'errors']) {
      click(document, `[data-ob-topic="${topic}"]`);
    }
  },
};

export const Quiz: Story = {
  name: '3 · The quiz',
  args: { scene: firstRun },
  play: async (context) => {
    await PickTopics.play?.(context);
    const document = await frameDocument(context.canvasElement, ONBOARDING);
    click(document, '[data-ob-step="2"] [data-ob-nav="3"]');
    click(document, '[data-ob-quiz-count="5"]');
  },
};

export const QuizOff: Story = {
  name: '3 · Quiz turned off',
  args: { scene: firstRun },
  play: async (context) => {
    await Quiz.play?.(context);
    const document = await frameDocument(context.canvasElement, ONBOARDING);
    click(document, '[data-ob-quiz-toggle="enabled"]');
  },
};

export const AnythingSpecific: Story = {
  name: '4 · Anything specific',
  args: { scene: firstRun },
  play: async (context) => {
    await Quiz.play?.(context);
    const document = await frameDocument(context.canvasElement, ONBOARDING);
    click(document, '[data-ob-step="3"] [data-ob-nav="4"]');
    const focus = document.querySelector('.ob-focus') as HTMLTextAreaElement;
    focus.value = 'Getting fluent in NestJS';
  },
};

export const TelemetryOptIn: Story = {
  name: '4 · Telemetry opt-in',
  args: { scene: firstRun },
  play: async (context) => {
    await AnythingSpecific.play?.(context);
    const document = await frameDocument(context.canvasElement, TELEMETRY);
    click(document, TELEMETRY);
  },
};

export const Editing: Story = {
  name: 'Editing saved topics',
  args: { scene: scene(idleState, { profile: demoProfile, isOnboarding: false, isEditing: true }) },
};
