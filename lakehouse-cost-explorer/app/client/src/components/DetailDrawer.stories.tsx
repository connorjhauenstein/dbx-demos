import type { Meta, StoryObj } from '@storybook/react';
import { DetailDrawer } from './DetailDrawer';

const meta = { title: 'Cost/DetailDrawer', component: DetailDrawer } satisfies Meta<typeof DetailDrawer>;
export default meta;
type S = StoryObj<typeof meta>;
const host = 'https://example.cloud.databricks.com';

export const Query: S = { args: { host, onClose: () => {}, leaf: {
  parent: { kind: 'split', view: 'tag', path: ['product'], product: '', workspaceId: '1234567890', warehouseId: 'w1', warehouseLabel: 'dbt_shared', splitKey: 'cost_service: orders' },
  row: { key: '01ef-abc', label: 'create or replace table main.analytics.fct_daily_orders as select ...', usd: 1.82, dbus: 2.6, n: 1,
    raw: { executed_by: 'dbt-sp', start_time: '2026-11-12 04:15:03', task_ms: 48211, client_application: 'Databricks Dbt' } } } } };
export const JobRun: S = { args: { host, onClose: () => {}, leaf: {
  parent: { kind: 'resource', view: 'tag', path: [], product: '', workspaceId: '1234567890', resourceType: 'job', resourceId: '123', label: 'nightly_sessions' },
  row: { key: '987654', label: '987654', usd: 12.4, dbus: 17.7, n: 0, raw: { first_hr: '2026-11-12 02:00:00' } } } } };
export const Closed: S = { args: { host, onClose: () => {}, leaf: null } };
