import type { Meta, StoryObj } from '@storybook/react';
import { QueriesTable } from './QueriesTable';
import type { ChildRow } from '../data/nodes';

const q = (key: string, label: string, kind: string, usdv: number): ChildRow => ({
  key, label, usd: usdv, dbus: usdv / 0.7, n: 1,
  raw: { kind, warehouse_name: 'shared-bi-warehouse', executed_by: 'sam@example.com', start_time: '2026-11-12T12:46:22Z', task_ms: 4200, split_key: 'client: Databricks SQL Editor' },
});
const rows = [q('1', 'create or replace table main.analytics.fct_late_shipments as select …', 'dbt', 1.82),
  q('2', 'Query 01f1d262 · sam@example.com · 2026-10-28 00:00', 'dashboard', 9.05), q('3', 'select * from samples.tpch.orders limit 100', 'sql_editor', 0.34)];
const noop = () => {};
const meta = { title: 'Queries/QueriesTable', component: QueriesTable } satisfies Meta<typeof QueriesTable>;
export default meta;
type S = StoryObj<typeof meta>;

export const Default: S = { args: { rows, loading: false, error: null, filtered: false, onOpen: noop, onClearFilters: noop } };
export const Loading: S = { args: { rows: [], loading: true, error: null, filtered: false, onOpen: noop, onClearFilters: noop } };
export const NoMatches: S = { args: { rows: [], loading: false, error: null, filtered: true, onOpen: noop, onClearFilters: noop } };
export const Empty: S = { args: { rows: [], loading: false, error: null, filtered: false, onOpen: noop, onClearFilters: noop } };
export const Failed: S = { args: { rows: [], loading: false, error: 'Statement timed out after 120s', filtered: false, onOpen: noop, onClearFilters: noop } };
