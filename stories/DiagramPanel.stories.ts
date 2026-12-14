import type { Meta, StoryObj } from '@storybook/html-vite';

import { demoDiagram } from './support/demo';
import { diagramFrame } from './support/frame';
import { themeOf } from './support/meta';

type Args = { source: string; width: number; height: number };

const meta: Meta<Args> = {
  title: 'Guide/Diagram panel',
  args: { source: demoDiagram, width: 760, height: 420 },
  argTypes: {
    source: { control: 'text', description: 'Mermaid source' },
    width: { control: { type: 'range', min: 320, max: 1200, step: 20 } },
    height: { control: { type: 'range', min: 240, max: 900, step: 20 } },
  },
  render: ({ source, width, height }, { globals }) => diagramFrame(source, { theme: themeOf(globals), width, height }),
};

export default meta;

export const Flowchart: StoryObj<Args> = {};
