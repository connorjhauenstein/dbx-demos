import type { Meta, StoryObj } from '@storybook/react';
import { TablesView } from './TablesView';

const row = (t: string, total: number, extra: Record<string, unknown>) => ({ key: t, label: t, usd: total, dbus: 0, n: 0, raw: extra });
const meta = { title: 'Cost/TablesView', component: TablesView } satisfies Meta<typeof TablesView>;
export default meta;
type S = StoryObj<typeof meta>;
export const WithBackfill: S = { args: { loading: false, error: null, onOpen: () => {}, rows: [
  row('main.analytics.raw_events', 41.2, { query_write_usd: 0, job_write_usd: 39.9, pipeline_write_usd: 0, po_usd: 0.4, storage_usd: 0.9, gb: 1.2, n_writers: 2 }),
  row('main.analytics.fct_shipping_modes', 6.1, { query_write_usd: 5.7, job_write_usd: 0.3, pipeline_write_usd: 0, po_usd: 0, storage_usd: 0.1, gb: 0.01, n_writers: 2 }),
] } };
export const Empty: S = { args: { loading: false, error: null, onOpen: () => {}, rows: [] } };
