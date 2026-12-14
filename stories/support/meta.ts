import type { Meta } from '@storybook/html-vite';

import type { ThemeName } from './themes';

export type FrameArgs = { width: number; height: number };

export const frameArgs: Meta<FrameArgs> = {
  args: { width: 380, height: 780 },
  argTypes: {
    width: { control: { type: 'range', min: 260, max: 640, step: 10 }, description: 'Sidebar width in pixels' },
    height: { control: { type: 'range', min: 400, max: 1200, step: 20 }, description: 'Sidebar height in pixels' },
  },
};

export const themeOf = (globals: Record<string, unknown>): ThemeName => {
  if (globals.theme === 'light') {
    return 'light';
  }
  return 'dark';
};
