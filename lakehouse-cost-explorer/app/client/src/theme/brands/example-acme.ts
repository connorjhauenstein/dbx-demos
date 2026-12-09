import type { Brand } from './types';

// Worked example of a customer overlay. Copy this file, rename it, and set CE_THEME=<name>.
export const exampleAcme: Brand = {
  name: 'example-acme',
  title: 'Acme Cloud Costs',
  org: 'Acme',
  light: { '--brand': '#6B3FA0', '--data': '#6B3FA0', '--chart-1': '#3B1F5E', '--chart-2': '#6B3FA0', '--chart-3': '#9068C2', '--font-ui': "'Inter', -apple-system, 'Segoe UI', sans-serif" },
  dark: { '--brand': '#A98BD6', '--data': '#A98BD6', '--chart-1': '#E4D8F4', '--chart-2': '#C3ACE5', '--chart-3': '#A98BD6' },
};
