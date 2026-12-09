import { changePct } from '../data/overview';
import type { Meta, StoryObj } from '@storybook/react';
import { KpiCard } from './KpiCard';

const meta = {
  title: 'Overview/KpiCard', component: KpiCard,
  decorators: [(Story) => <div className="landscape" style={{ maxWidth: 320 }}><Story /></div>],
} satisfies Meta<typeof KpiCard>;
export default meta;
type S = StoryObj<typeof meta>;

export const Up: S = { args: { label: 'Total spend · 30d', value: '$20,610', change: changePct(20610, 19798) } };
export const Down: S = { args: { label: 'Total spend · 30d', value: '$18,900', change: changePct(18900, 20588) } };
export const NoPrior: S = { args: { label: 'Total spend · 30d', value: '$20,610', change: changePct(20610, null) } };
export const PriorTooSmall: S = { args: { label: 'Total spend · 30d', value: '$1,614', change: changePct(1614, 230) } };
export const WithHint: S = { args: { label: 'Shared-warehouse idle', value: '$1,237', hint: '6.0% of spend' } };
export const Loading: S = { args: { label: 'Total spend · 30d', value: null, loading: true } };
export const Failed: S = { args: { label: 'Total spend · 30d', value: null, error: 'PERMISSION_DENIED: system.billing.usage' } };
