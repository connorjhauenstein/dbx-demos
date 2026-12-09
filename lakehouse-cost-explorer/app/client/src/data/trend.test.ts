import { expect, it } from 'vitest';
import { pivotTrend } from './trend';

it('pivots long rows to one row per day, orders series by total with Other last, fills gaps with 0', () => {
  const out = pivotTrend([
    { day: '2026-11-01', series: 'Other', usd: 50 }, { day: '2026-11-01', series: 'a', usd: 1 },
    { day: '2026-11-01', series: 'b', usd: 5 }, { day: '2026-11-02', series: 'a', usd: 2 },
  ]);
  expect(out.series).toEqual(['b', 'a', 'Other']);
  expect(out.data).toEqual([{ day: '2026-11-01', a: 1, b: 5, Other: 50 }, { day: '2026-11-02', a: 2, b: 0, Other: 0 }]);
});
