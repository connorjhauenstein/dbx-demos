import type { Meta, StoryObj } from '@storybook/react';
import { TopListCard } from './TopListCard';

const rows = [
  { key: '1', label: 'kirchmaier_sql_warehouse', usd: 717.63, share: 0.23 },
  { key: '2', label: 'developer-day-wh', usd: 603.11, share: 0.2 },
  { key: '3', label: 'rob_peng_sql_wh', usd: 450.11, share: 0.15 },
  { key: '4', label: 'shared-bi-warehouse with a very long name that must truncate cleanly', usd: 393.95, share: 0.13 },
];
const meta = { title: 'Overview/TopListCard', component: TopListCard } satisfies Meta<typeof TopListCard>;
export default meta;
type S = StoryObj<typeof meta>;

export const Warehouses: S = { args: { title: 'Top warehouses', rows, onRowClick: () => {} } };
export const NotClickable: S = { args: { title: 'By product', rows } };
export const Loading: S = { args: { title: 'Top jobs', rows: [], loading: true } };
export const Empty: S = { args: { title: 'Top jobs', rows: [] } };
export const Failed: S = { args: { title: 'Top jobs', rows: [], error: 'Statement timed out after 120s' } };
