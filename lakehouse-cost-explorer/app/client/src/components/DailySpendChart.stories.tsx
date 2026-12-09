import type { Meta, StoryObj } from '@storybook/react';
import { DailySpendChart } from './DailySpendChart';

const data = Array.from({ length: 30 }, (_, i) => ({ day: `2026-10-${String(i + 1).padStart(2, '0')}`, usd: 600 + ((i * 37) % 250) }));
const meta = { title: 'Overview/DailySpendChart', component: DailySpendChart } satisfies Meta<typeof DailySpendChart>;
export default meta;
type S = StoryObj<typeof meta>;

export const Month: S = { args: { data } };
export const Loading: S = { args: { data: [], loading: true } };
export const Failed: S = { args: { data: [], error: 'PERMISSION_DENIED' } };
export const DaySelected: S = { args: { data, selectedDay: '2026-10-12', onSelectDay: () => {} } };
export const ByTag: S = {
  args: {
    data, mode: 'tag', onModeChange: () => {}, tagLabel: 'cost_function',
    stacked: {
      series: ['growth', 'core', '(untagged)'],
      data: data.map((d, i) => ({ day: d.day, growth: d.usd * 0.6, core: d.usd * 0.3, '(untagged)': (d.usd * 0.1 * (i % 3)) / 2 })),
    },
  },
};
export const ProductFocused: S = { args: { data, product: 'SQL', onClearProduct: () => {} } };
