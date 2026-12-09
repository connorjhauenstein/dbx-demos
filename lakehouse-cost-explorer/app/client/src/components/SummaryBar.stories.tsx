import type { Meta, StoryObj } from '@storybook/react';
import { SummaryBarView } from './SummaryBar';

const meta = { title: 'Cost/SummaryBar', component: SummaryBarView } satisfies Meta<typeof SummaryBarView>;
export default meta;
type S = StoryObj<typeof meta>;

const ok = { billed_usd: 12480.12, lines_usd: 12480.12, idle_usd: 870.4, unpriced_dbus: 2502, billed_through: '2026-11-12 09:00:00', reconciled: true };
export const Reconciled: S = { args: { summary: ok, loading: false, error: null } };
export const OffByCents: S = { args: { summary: { ...ok, lines_usd: 12479.9, reconciled: false }, loading: false, error: null } };
export const NoUnpriced: S = { args: { summary: { ...ok, unpriced_dbus: 0 }, loading: false, error: null } };
export const Loading: S = { args: { summary: null, loading: true, error: null } };
export const Failed: S = { args: { summary: null, loading: false, error: 'PERMISSION_DENIED: system.billing.usage' } };
