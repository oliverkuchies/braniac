import type { Preview } from '@storybook/html-vite';

const preview: Preview = {
  globalTypes: {
    theme: {
      description: 'VS Code colour theme',
      toolbar: {
        title: 'Theme',
        icon: 'paintbrush',
        items: [
          { value: 'dark', title: 'Dark 2026' },
          { value: 'light', title: 'Light 2026' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: 'dark' },
  parameters: {
    layout: 'centered',
    controls: { expanded: true },
  },
};

export default preview;
