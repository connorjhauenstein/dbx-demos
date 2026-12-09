import type { Preview } from '@storybook/react';
import '../client/src/index.css';
import { WithApp } from '../client/src/stories/fixtures';

const preview: Preview = {
  globalTypes: { mode: { description: 'Theme', toolbar: { items: ['light', 'dark'], dynamicTitle: true } } },
  initialGlobals: { mode: 'light' },
  decorators: [
    (Story, ctx) => {
      document.documentElement.classList.toggle('dark', ctx.globals.mode === 'dark');
      return <WithApp><Story /></WithApp>;
    },
  ],
};
export default preview;
