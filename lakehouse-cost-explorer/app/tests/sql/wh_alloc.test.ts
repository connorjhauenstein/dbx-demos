import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { expandSql } from '../../tools/expand-sql';
import { runSql } from '../../tools/run-sql';
import { load, num, PARTIALS } from './helpers';
import { billedCte, whQueriesCte, type BilledFx, type QueryFx } from './fixtures';

const WEIGHTING = /^-- weighting: (start_hour|overlap)/.exec(readFileSync(join(PARTIALS, 'q_hour_weight.sql'), 'utf8'))?.[1];

const alloc = (billed: BilledFx[], queries: QueryFx[]) => runSql(expandSql(`WITH
${billedCte(billed)},
${whQueriesCte(queries)},
-- @include q_hour_weight
,
-- @include wh_alloc
SELECT CAST(hr AS STRING) AS hr, coalesce(statement_id, '<idle>') AS who, line_type, sum(usd) AS usd
FROM wh_alloc GROUP BY ALL ORDER BY hr, who`, load));

const wh = (hr: string, usd: number, product = 'SQL'): BilledFx =>
  ({ hr, product, dbus: usd / 2, usd, md: { warehouse_id: 'w1' }, tags: { cost_function: 'data-platform' } });
const q = (id: string, start: string, end: string, taskMs: number, execMs = taskMs): QueryFx => ({ wh: 'w1', id, start, end, taskMs, execMs });
const usdOf = (rows: ReturnType<typeof alloc>, who: string) =>
  rows.filter((r) => r.who === who).reduce((s, r) => s + num(r.usd), 0);
const total = (rows: ReturnType<typeof alloc>) => rows.reduce((s, r) => s + num(r.usd), 0);
const HOUR_MS = 3_600_000;

describe('wh_alloc', () => {
  it('declares its weighting rule', () => expect(WEIGHTING).toMatch(/start_hour|overlap/));

  it('charges queries only for the share of the hour they were executing; the rest is Idle', () => {
    // 2 minutes of execution in a $10 hour = 1/30 of the hour, split 3:1 by compute.
    const rows = alloc([wh('2026-11-01 10:00:00', 10)],
      [q('q1', '2026-11-01 10:05:00', '2026-11-01 10:06:00', 3000, 60_000), q('q2', '2026-11-01 10:20:00', '2026-11-01 10:21:00', 1000, 60_000)]);
    expect(usdOf(rows, 'q1')).toBeCloseTo(10 / 30 * 0.75, 6);
    expect(usdOf(rows, 'q2')).toBeCloseTo(10 / 30 * 0.25, 6);
    expect(usdOf(rows, '<idle>')).toBeCloseTo(10 - 10 / 30, 6);
    expect(total(rows)).toBeCloseTo(10, 6);
  });

  it('does not charge a lone 2 second query for the whole hour the warehouse stayed up', () => {
    const rows = alloc([wh('2026-11-01 09:00:00', 8.4)], [q('lone', '2026-11-01 09:16:00', '2026-11-01 09:16:03', 300, 2400)]);
    expect(usdOf(rows, 'lone')).toBeCloseTo(8.4 * 2400 / HOUR_MS, 6);
    expect(usdOf(rows, 'lone')).toBeLessThan(0.01);
    expect(total(rows)).toBeCloseTo(8.4, 6);
  });

  it('counts overlapping queries once: ten concurrent one-minute queries keep the warehouse busy one minute', () => {
    const many = Array.from({ length: 10 }, (_, i) => q(`c${i}`, '2026-11-01 16:10:00', '2026-11-01 16:11:00', 1000, 60_000));
    const rows = alloc([wh('2026-11-01 16:00:00', 6)], many);
    const queryUsd = rows.filter((r) => r.line_type === 'wh_query').reduce((s, r) => s + num(r.usd), 0);
    expect(queryUsd).toBeCloseTo(6 / 60, 6);
    expect(usdOf(rows, '<idle>')).toBeCloseTo(6 - 6 / 60, 6);
  });

  it('charges the whole hour to queries when they keep the warehouse busy all hour (no Idle line)', () => {
    const rows = alloc([wh('2026-11-01 17:00:00', 12)],
      [q('a', '2026-11-01 17:00:00', '2026-11-01 17:40:00', 1000, 40 * 60_000), q('b', '2026-11-01 17:30:00', '2026-11-01 18:00:00', 3000, 30 * 60_000)]);
    expect(rows.filter((r) => r.line_type === 'wh_idle')).toHaveLength(0);
    expect(usdOf(rows, 'a') + usdOf(rows, 'b')).toBeCloseTo(12, 6);
  });

  it('makes a billed hour with no queries fully idle (Review Focus 3)', () => {
    const rows = alloc([wh('2026-11-01 11:00:00', 4)], []);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ hr: '2026-11-01 11:00:00', who: '<idle>', line_type: 'wh_idle' });
    expect(num(rows[0].usd)).toBeCloseTo(4, 6);
  });

  it('makes a billed hour with only zero-work queries fully idle (Review Focus 3)', () => {
    const rows = alloc([wh('2026-11-01 12:00:00', 6)], [q('q3', '2026-11-01 12:01:00', '2026-11-01 12:01:00', 0)]);
    expect(usdOf(rows, '<idle>')).toBeCloseTo(6, 6);
    expect(usdOf(rows, 'q3')).toBe(0);
  });

  it('allocates every product billed on the warehouse in that hour by the same busy share', () => {
    const rows = alloc([wh('2026-11-01 13:00:00', 8), wh('2026-11-01 13:00:00', 2, 'AI_FUNCTIONS')],
      [q('q4', '2026-11-01 13:00:00', '2026-11-01 13:01:00', 1000, 60_000), q('q5', '2026-11-01 13:10:00', '2026-11-01 13:11:00', 3000, 60_000)]);
    expect(usdOf(rows, 'q4')).toBeCloseTo(10 / 30 * 0.25, 6);
    expect(usdOf(rows, 'q5')).toBeCloseTo(10 / 30 * 0.75, 6);
    expect(total(rows)).toBeCloseTo(10, 6);
  });

  it('charges a query queued in one hour and executing in the next only to the hour it executed in', () => {
    // q waited 10:50-11:05 (queue + compile) and executed 11:05-11:10; r ran 10:20-10:30. Hour 10's busy time is r's alone.
    const rows = alloc([wh('2026-11-01 10:00:00', 12), wh('2026-11-01 11:00:00', 12)],
      [q('queued', '2026-11-01 10:50:00', '2026-11-01 11:10:00', 5 * 60_000, 5 * 60_000), q('r', '2026-11-01 10:20:00', '2026-11-01 10:30:00', 10 * 60_000, 10 * 60_000)]);
    const at = (who: string, hr: string) => rows.filter((x) => x.who === who && x.hr === hr).reduce((t, x) => t + num(x.usd), 0);
    expect(at('queued', '2026-11-01 10:00:00')).toBe(0);                                  // it was only waiting in hour 10
    expect(at('r', '2026-11-01 10:00:00')).toBeCloseTo(12 * 10 / 60, 6);                   // r is the hour's only executor
    expect(at('queued', '2026-11-01 11:00:00')).toBeCloseTo(12 * 5 / 60, 6);
    expect(total(rows)).toBeCloseTo(24, 6);
  });

  it('splits a query spanning an hour boundary by the time it executed in each hour, and still reconciles', () => {
    // qa executes 14:30-15:30; qb (inside it) 15:00-15:10. Busy: hour 14 = 30 min, hour 15 = 30 min (qb overlaps qa).
    const rows = alloc([wh('2026-11-01 14:00:00', 10), wh('2026-11-01 15:00:00', 10)],
      [q('qa', '2026-11-01 14:30:00', '2026-11-01 15:30:00', HOUR_MS, HOUR_MS), q('qb', '2026-11-01 15:00:00', '2026-11-01 15:10:00', 600_000, 600_000)]);
    expect(usdOf(rows, 'qa')).toBeCloseTo(5 + 5 * 0.75, 6);
    expect(usdOf(rows, 'qb')).toBeCloseTo(5 * 0.25, 6);
    expect(usdOf(rows, '<idle>')).toBeCloseTo(10, 6);
    expect(total(rows)).toBeCloseTo(20, 6);
  });

  it('takes the warehouse tags of the latest usage record in the hour, whatever the row order', () => {
    const rec = (end: string, group: string): BilledFx =>
      ({ hr: '2026-11-01 18:00:00', end, product: 'SQL', dbus: 1, usd: 2, md: { warehouse_id: 'w1' }, tags: { cost_function: group } });
    const tagsOf = (billed: BilledFx[]) => runSql(expandSql(`WITH
${billedCte(billed)},
${whQueriesCte([])},
-- @include q_hour_weight
,
-- @include wh_alloc
SELECT wh_tags['cost_function'] AS grp FROM wh_alloc`, load))[0].grp;
    const early = rec('2026-11-01 18:30:00', 'early'), late = rec('2026-11-01 19:00:00', 'late');
    expect(tagsOf([early, late])).toBe('late');
    expect(tagsOf([late, early])).toBe('late');
  });
});
