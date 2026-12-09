import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../client/src/**/*.stories.tsx'],
  addons: ['@storybook/addon-a11y'],
};
export default config;
