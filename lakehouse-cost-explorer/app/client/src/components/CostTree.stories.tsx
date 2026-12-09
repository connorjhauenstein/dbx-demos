import type { Meta, StoryObj } from '@storybook/react';
import { CostTreeFrame, TreeLevelView } from './CostTree';
import type { ChildRow } from '../data/nodes';

const r = (key: string, usdv: number, extra: Record<string, unknown> = {}): ChildRow => ({ key, label: key, usd: usdv, dbus: usdv / 0.7, n: 3, raw: extra });
const rows = [r('data-platform', 4210.5), r('product', 3120.25), r('(untagged)', 1890), r('__more__', 120.4)];
const noop = () => {};
const describe = (x: ChildRow) => ({ text: x.label, ...(x.raw.resource_type ? { type: x.raw.resource_type === 'job' ? 'Job' : 'Warehouse share' } : {}) });
const base = { depth: 0, describe, canExpand: (x: ChildRow) => x.key !== '__more__', renderChildren: () => null, onFocus: noop, onLeaf: noop, onRetry: noop };

const meta = { title: 'Cost/CostTree', component: TreeLevelView, decorators: [(S) => <CostTreeFrame><S /></CostTreeFrame>] } satisfies Meta<typeof TreeLevelView>;
export default meta;
type S = StoryObj<typeof meta>;

export const Groups: S = { args: { ...base, rows, loading: false, error: null } };
export const JobsWithDrivenWarehouse: S = { args: { ...base, rows: [r('nightly_sessions', 1204, { resource_type: 'job', driven_usd: 320 }), r('dbt_shared', 890, { resource_type: 'warehouse' })], loading: false, error: null } };
export const Loading: S = { args: { ...base, rows: [], loading: true, error: null } };
export const Empty: S = { args: { ...base, rows: [], loading: false, error: null } };
export const Failed: S = { args: { ...base, rows: [], loading: false, error: 'Statement timed out after 120s' } };
