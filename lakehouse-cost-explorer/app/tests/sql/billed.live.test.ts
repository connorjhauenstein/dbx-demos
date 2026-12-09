import { expect, it } from 'vitest';
import { expandSql } from '../../tools/expand-sql';
import { runSql } from '../../tools/run-sql';
import { devParams, load, num } from './helpers';

it('price join neither drops nor duplicates usage rows', () => {
  const sql = expandSql(`WITH
-- @include billed
SELECT
  (SELECT sum(dbus) FROM billed) AS billed_dbus,
  (SELECT sum(usage_quantity) FROM system.billing.usage
     WHERE workspace_id = :workspace_ids
       AND usage_date BETWEEN CAST(:date_from AS DATE) AND CAST(:date_to AS DATE)) AS raw_dbus,
  (SELECT sum(usd) FROM billed) AS usd,
  (SELECT sum(unpriced_dbus) FROM billed) AS unpriced`, load);
  const [r] = runSql(sql, devParams());
  expect(Math.abs(num(r.billed_dbus) - num(r.raw_dbus))).toBeLessThan(1e-6);
  expect(num(r.usd)).toBeGreaterThan(0);
  expect(num(r.unpriced)).toBeGreaterThanOrEqual(0);
});
