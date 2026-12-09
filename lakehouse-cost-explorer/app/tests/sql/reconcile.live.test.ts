import { expect, it } from 'vitest';
import { expandSql } from '../../tools/expand-sql';
import { runSql } from '../../tools/run-sql';
import { devParams, load, num } from './helpers';

const live = (select: string, overrides: Record<string, string> = {}) => runSql(expandSql(`WITH\n-- @include all_lines\n${select}`, load), devParams(overrides));
const day = (o: number) => new Date(Date.now() - o * 86_400_000).toISOString().slice(0, 10);
// These dbt queries are recent, so the check looks at the last two days (not the settled default range).
const RECENT = { date_from: day(2), date_to: day(0) };

it('cost_lines reconciles to billed $ for the dev workspace (last 14 days)', () => {
  const t0 = Date.now();
  const [r] = live(`SELECT (SELECT sum(usd) FROM billed) AS b, (SELECT sum(usd) FROM cost_lines) AS l, (SELECT sum(usd) FROM in_scope) AS s`);
  console.log(`full scan ${(Date.now() - t0) / 1000}s, billed $${num(r.b).toFixed(2)}`);
  expect(Math.abs(num(r.b) - num(r.l))).toBeLessThan(0.01);
  expect(Math.abs(num(r.l) - num(r.s))).toBeLessThan(0.01);
});

it('every warehouse: allocated + idle = billed', () => {
  const off = live(`SELECT coalesce(b.wh, a.wh) AS wh, b.usd AS billed, a.usd AS alloc
    FROM (SELECT md.warehouse_id AS wh, sum(usd) AS usd FROM billed WHERE md.warehouse_id IS NOT NULL GROUP BY 1) b
    FULL OUTER JOIN (SELECT warehouse_id AS wh, sum(usd) AS usd FROM wh_alloc GROUP BY 1) a ON a.wh = b.wh
    WHERE abs(coalesce(b.usd, 0) - coalesce(a.usd, 0)) > 0.01`);
  expect(off).toEqual([]);
});

// Set CE_DBT_WAREHOUSE_ID to a warehouse whose dbt queries carry cost_service tags orders/shipping/revenue.
it.skipIf(!process.env.CE_DBT_WAREHOUSE_ID)('dbt warehouse queries land under their cost_service', () => {
  const [r] = live(`SELECT count(*) AS n FROM cost_lines
    WHERE resource_id = '${process.env.CE_DBT_WAREHOUSE_ID}' AND line_type = 'wh_query' AND level_vals[1] IN ('orders', 'shipping', 'revenue')`, RECENT);
  expect(num(r.n)).toBeGreaterThan(0);
});
