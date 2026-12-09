import type { Meta, StoryObj } from '@storybook/react';
import { Breadcrumb } from './Breadcrumb';
import { TAG_ROOT } from '../data/nodes';

const meta = { title: 'Cost/Breadcrumb', component: Breadcrumb } satisfies Meta<typeof Breadcrumb>;
export default meta;
export const Deep: StoryObj<typeof meta> = {
  args: { onNavigate: () => {}, crumbs: [{ label: 'All', node: TAG_ROOT }, { label: 'cost_function: product', node: TAG_ROOT }, { label: 'dbt_shared', node: TAG_ROOT }, { label: 'cost_service: orders', node: TAG_ROOT }] },
};
export const Root: StoryObj<typeof meta> = { args: { onNavigate: () => {}, crumbs: [{ label: 'All', node: TAG_ROOT }] } };
