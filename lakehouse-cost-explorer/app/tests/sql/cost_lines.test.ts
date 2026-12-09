import { describe, expect, it } from 'vitest';
import { expandSql } from '../../tools/expand-sql';
import { runSql, type SqlParam } from '../../tools/run-sql';
import { load, num } from './helpers';
import { billedCte, whQueriesCte, type BilledFx, type QueryFx } from './fixtures';

const H10 = '2026-11-01 10:00:00';
const ORDERS = { cost_function: 'product', cost_service: 'orders' };
const BILLED: BilledFx[] = [
  { hr: H10, dbus: 2, usd: 3, md: { job_id: 'j1', job_run_id: 'r1' }, tags: ORDERS },
  { hr: H10, dbus: -0.25, usd: -0.5, md: { job_id: 'j1', job_run_id: 'r1' }, tags: ORDERS },          // correction row
  { hr: H10, dbus: 1, usd: 1, md: { job_id: 'j2', job_run_id: 'r2' } },                                  // untagged
  { hr: H10, product: 'GENIE', dbus: 5, usd: null },                                                     // unpriced
  { hr: H10, dbus: 1, usd: 1, md: { job_id: 'j3', job_run_id: 'r3' }, tags: { cost_function: 'R&D, "EMEA"', cost_service: 'a/b' } },
  { hr: H10, product: 'SQL', dbus: 5, usd: 10, md: { warehouse_id: 'w1' }, tags: { cost_function: 'data-platform' } },
  { hr: '2026-11-01 11:00:00', product: 'SQL', dbus: 1, usd: 2, md: { warehouse_id: 'w1' }, tags: { cost_function: 'data-platform' } },
];
const QUERIES: QueryFx[] = [
  { wh: 'w1', id: 'qa', start: '2026-11-01 10:05:00', end: '2026-11-01 10:06:00', taskMs: 3000, execMs: 60_000, tags: { cost_service: 'orders', '@@dbt_model_name': 'fct_daily_orders' }, job: 'jdbt' },
  { wh: 'w1', id: 'qb', start: '2026-11-01 10:20:00', end: '2026-11-01 10:21:00', taskMs: 1000, execMs: 60_000, tags: { '@@dbt_model_name': 'adhoc_customer_counts' } },
  { wh: 'w1', id: 'qc', start: '2026-11-01 10:30:00', end: '2026-11-01 10:31:00', taskMs: 1000, execMs: 60_000, client: 'Databricks SQL Editor' },
  { wh: 'w1', id: 'qd', start: '2026-11-01 10:40:00', end: '2026-11-01 10:41:00', taskMs: 0, execMs: 60_000, client: '  ', user: 'svc@example.com' },
];
const CHAIN = ['tag:cost_service', 'tag:@@dbt_model_name', 'client_application', 'executed_by'];
const params = (levels: string[][], path: string[] = [], chain: string[] = CHAIN): SqlParam[] => [
  { name: 'levels_json', value: JSON.stringify(levels), type: 'STRING' },
  { name: 'split_chain_json', value: JSON.stringify(chain), type: 'STRING' },
  { name: 'path_json', value: JSON.stringify(path), type: 'STRING' },
  { name: 'product', value: '', type: 'STRING' },
  { name: 'sku', value: '', type: 'STRING' },
  { name: 'basis', value: 'list', type: 'STRING' },
  { name: 'discount_pct', value: '0', type: 'DOUBLE' },
];
const lines = (select: string, p: SqlParam[]) => runSql(expandSql(`WITH
${billedCte(BILLED)},
${whQueriesCte(QUERIES)},
-- @include q_hour_weight
,
-- @include wh_alloc
,
-- @include cost_lines
,
-- @include in_scope
${select}`, load), p);
const TWO = [['cost_function'], ['cost_service']];

describe('cost_lines', () => {
  it('reconciles to billed $ including corrections, and counts unpriced DBUs (Review Focus 4)', () => {
    const [r] = lines('SELECT (SELECT sum(usd) FROM cost_lines) AS l, (SELECT sum(usd) FROM billed) AS b, (SELECT sum(unpriced_dbus) FROM cost_lines) AS u', params(TWO));
    expect(num(r.l)).toBeCloseTo(num(r.b), 6);
    expect(num(r.l)).toBeCloseTo(16.5, 6);
    expect(num(r.u)).toBeCloseTo(5, 6);
  });

  it('places warehouse queries by query tags with per-level fallback to warehouse tags', () => {
    const rows = lines(`SELECT coalesce(statement_id, line_type) AS id, to_json(level_vals) AS lv, child_id, usd
      FROM cost_lines WHERE resource_type = 'warehouse' ORDER BY id`, params(TWO));
    const by = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(JSON.parse(by.qa.lv!)).toEqual(['data-platform', 'orders']);
    expect(by.qa.child_id).toBe('cost_service: orders');
    expect(num(by.qa.usd)).toBeCloseTo(10 * (4 / 60) * 0.6, 6); // 4 busy minutes of the hour, 3000/5000 of the compute
    expect(JSON.parse(by.qb.lv!)).toEqual(['data-platform', '(untagged)']);
    expect(by.qb.child_id).toBe('@@dbt_model_name: adhoc_customer_counts');
    expect(by.qc.child_id).toBe('client: Databricks SQL Editor');
    expect(by.qd.child_id).toBe('user: svc@example.com'); // blank client_application falls through the chain
    const idle = rows.filter((r) => r.id === 'wh_idle');
    expect(idle.map((r) => r.child_id)).toEqual(['Idle', 'Idle']);
    expect(idle.reduce((s, r) => s + num(r.usd), 0)).toBeCloseTo(2 + 10 * (1 - 4 / 60), 6); // the empty 11:00 hour plus the unused part of 10:00
    expect(JSON.parse(idle[0].lv!)).toEqual(['data-platform', '(untagged)']);
  });

  it('marks untagged billed rows and uses run ids as children', () => {
    const [r] = lines(`SELECT to_json(level_vals) AS lv, resource_type, child_id FROM cost_lines WHERE resource_id = 'j2'`, params(TWO));
    expect(JSON.parse(r.lv!)).toEqual(['(untagged)', '(untagged)']);
    expect(r.resource_type).toBe('job');
    expect(r.child_id).toBe('r2');
  });

  it('scopes by a path whose value contains commas and quotes (Review Focus 2)', () => {
    const rows = lines('SELECT resource_id, sum(usd) AS usd FROM in_scope GROUP BY 1', params(TWO, ['R&D, "EMEA"']));
    expect(rows).toHaveLength(1);
    expect(rows[0].resource_id).toBe('j3');
  });

  it('works with zero configured levels (Review Focus 5)', () => {
    const [r] = lines("SELECT count_if(size(level_vals) <> 0) AS bad, sum(usd) AS usd FROM in_scope", params([]));
    expect(num(r.bad)).toBe(0);
    expect(num(r.usd)).toBeCloseTo(16.5, 6);
  });

  it('skips split-chain levels already fixed by the tag path, so a warehouse slice splits by dbt model', () => {
    const chain = ['tag:cost_function', 'tag:cost_service', 'tag:@@dbt_model_name', 'client_application', 'executed_by'];
    const at = (path: string[]) => lines(`SELECT child_id FROM cost_lines WHERE statement_id = 'qa'`, params(TWO, path, chain))[0].child_id;
    expect(at([])).toBe('cost_service: orders');                                   // By resource: levels first
    expect(at(['data-platform', 'orders'])).toBe('@@dbt_model_name: fct_daily_orders'); // By tag slice: levels fixed
  });

  it('carries per-query attributes on warehouse query lines (so downstream views need no second scan)', () => {
    const chain = ['tag:cost_function', 'tag:cost_service', 'tag:@@dbt_model_name', 'client_application', 'executed_by'];
    const [qa] = lines(`SELECT statement_label, kind, executed_by, task_ms, dbt_model, child_id, child_id_tagged FROM cost_lines WHERE statement_id = 'qa'`, params(TWO, [], chain));
    expect(qa).toMatchObject({ statement_label: 'select /* qa */ 1', kind: 'dbt', executed_by: 'dbt@example.com', dbt_model: 'fct_daily_orders' });
    expect(num(qa.task_ms)).toBe(3000);
    expect(qa.child_id).toBe('cost_service: orders');                         // grouping with no tag levels fixed (By product)
    expect(qa.child_id_tagged).toBe('@@dbt_model_name: fct_daily_orders');    // grouping with every tag level fixed (By tag)
    const [job] = lines(`SELECT statement_label, kind, child_id_tagged FROM cost_lines WHERE resource_id = 'j1' LIMIT 1`, params(TWO));
    expect(job.statement_label).toBeNull();
    expect(job.kind).toBeNull();
  });
});
