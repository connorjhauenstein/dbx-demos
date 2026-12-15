import { beforeAll, describe, expect, it } from 'vitest';
import { fileLoader } from '../../tools/expand-sql';
import { buildAll, MATERIALIZED_OVERRIDES } from '../../tools/build-queries';
import { buildRefreshStatements, JOB_PARAMETER_NAMES } from '../../tools/refresh-sql';
import { runSql, type SqlParam } from '../../tools/run-sql';
import { devParams, num, PARTIALS } from './helpers';

// Set CE_TEST_MAT_SCHEMA to a scratch catalog.schema you can create tables in; the test recreates its tables.
const SCHEMA = process.env.CE_TEST_MAT_SCHEMA;
const live = buildAll();
const mat = SCHEMA ? buildAll({ overrides: MATERIALIZED_OVERRIDES, matSchema: SCHEMA }) : new Map<string, string>();

type Row = Record<string, string | null>;
const run = (variant: Map<string, string>, key: string, extra: Record<string, string> = {}, overrides: Record<string, string> = {}): Row[] => {
  const params = new Map<string, SqlParam>(devParams(overrides).map((p) => [p.name, p]));
  for (const [name, value] of Object.entries(extra)) params.set(name, { name, value, type: 'STRING' });   // extras override defaults by name
  return runSql(variant.get(`${key}.sql`)!, [...params.values()]);
};

/** Same rows (by key) with numeric columns within a cent. */
function expectSame(key: string, a: Row[], b: Row[], rowKey: (r: Row) => string, numeric = ['usd']) {
  const index = (rows: Row[]) => new Map(rows.map((r) => [rowKey(r), r]));
  const [ia, ib] = [index(a), index(b)];
  expect([...ib.keys()].sort(), `${key}: same rows`).toEqual([...ia.keys()].sort());
  for (const [k, ra] of ia) for (const col of numeric) {
    expect(Math.abs(num(ra[col]) - num(ib.get(k)![col])), `${key} ${k} ${col}`).toBeLessThan(0.01);
  }
}

describe.skipIf(!SCHEMA)('materialized queries match live queries', () => {
  beforeAll(() => {
    const [catalog, schema] = SCHEMA!.split('.');
    runSql(`CREATE SCHEMA IF NOT EXISTS \`${catalog}\`.\`${schema}\``);
    for (const t of ['cost_lines', 'cost_reconcile', 'cost_names']) runSql(`DROP TABLE IF EXISTS \`${catalog}\`.\`${schema}\`.${t}`);
    const dp = Object.fromEntries(devParams().map((p) => [p.name, p.value]));
    const jobParams: SqlParam[] = JOB_PARAMETER_NAMES.map((name) => ({
      name, type: 'STRING' as const,
      value: ({ workspace_ids: dp.workspace_ids, discount_pct: '0', hierarchy_levels: '["cost_function","cost_service"]', tag_aliases: '{}',
        warehouse_split_chain: '[]', path_json: '[]', product: '', backfill_days: '20', refresh_days: '3' } as Record<string, string>)[name],
    }));
    for (const stmt of buildRefreshStatements(fileLoader(PARTIALS), SCHEMA!)) runSql(stmt, jobParams);
  });

  it('a second refresh is idempotent (REPLACE USING replaces, never duplicates)', () => {
    const before = num(runSql(`SELECT count(*) AS n FROM ${SCHEMA}.cost_lines`)[0].n);
    const dp = Object.fromEntries(devParams().map((p) => [p.name, p.value]));
    const params: SqlParam[] = JOB_PARAMETER_NAMES.map((name) => ({
      name, type: 'STRING' as const,
      value: ({ workspace_ids: dp.workspace_ids, discount_pct: '0', hierarchy_levels: '["cost_function","cost_service"]', tag_aliases: '{}',
        warehouse_split_chain: '[]', path_json: '[]', product: '', backfill_days: '20', refresh_days: '3' } as Record<string, string>)[name],
    }));
    const stmts = buildRefreshStatements(fileLoader(PARTIALS), SCHEMA!);
    for (const stmt of stmts.filter((x) => /cost_usage_snapshot|^INSERT INTO \S+\.cost_lines /.test(x))) runSql(stmt, params);
    const after = num(runSql(`SELECT count(*) AS n FROM ${SCHEMA}.cost_lines`)[0].n);
    expect(Math.abs(after - before) / before).toBeLessThan(0.02);   // only today's in-flight rows may change
  });

  it('summary reconciles and matches, in list and net price modes', () => {
    for (const discount of ['0', '10']) {
      const [l] = run(live, 'summary', { path_json: '[]', product: '' }, { discount_pct: discount });
      const [m] = run(mat, 'summary', { path_json: '[]', product: '' }, { discount_pct: discount });
      for (const col of ['billed_usd', 'lines_usd', 'idle_usd', 'unpriced_dbus']) expect(Math.abs(num(l[col]) - num(m[col])), `${col} @${discount}%`).toBeLessThan(0.01);
      expect(Math.abs(num(m.billed_usd) - num(m.lines_usd))).toBeLessThan(0.01);
    }
  });

  const scope = (path: string[] = [], product = '') => ({ path_json: JSON.stringify(path), product });
  it('tag groups, products and the trend match', () => {
    const t = run(live, 'tag_children', scope());
    expectSame('tag_children', t, run(mat, 'tag_children', scope()), (r) => r.key!);
    expectSame('tag_children[0]', run(live, 'tag_children', scope([t[0].key!])), run(mat, 'tag_children', scope([t[0].key!])), (r) => r.key!);
    expectSame('product_children', run(live, 'product_children', scope()), run(mat, 'product_children', scope()), (r) => r.key!);
    for (const group_by of ['tag', 'product']) {
      expectSame(`trend ${group_by}`, run(live, 'trend', { ...scope(), group_by }), run(mat, 'trend', { ...scope(), group_by }), (r) => `${r.day}|${r.series}`);
    }
  });

  it('resources, warehouse splits and their queries match', () => {
    const l = run(live, 'resource_children', scope());
    expectSame('resource_children', l, run(mat, 'resource_children', scope()), (r) => r.key!);
    const wh = run(live, 'resource_children', scope([], 'SQL')).find((r) => r.resource_type === 'warehouse')!;
    const nodeExtra = { workspace_id: wh.workspace_id!, resource_type: 'warehouse', resource_id: wh.resource_id! };
    const kids = run(live, 'node_children', nodeExtra, scope([], 'SQL'));
    expectSame('node_children', kids, run(mat, 'node_children', nodeExtra, scope([], 'SQL')), (r) => r.key!);
    const split = kids.find((k) => k.key !== 'Idle' && k.key !== '__more__')!;
    const stmtExtra = { workspace_id: wh.workspace_id!, warehouse_id: wh.resource_id!, split_key: split.key! };
    expectSame('statement_children', run(live, 'statement_children', stmtExtra, scope([], 'SQL')), run(mat, 'statement_children', stmtExtra, scope([], 'SQL')), (r) => r.key!);
  });

  it('top lists and the top queries (with a filter) match', () => {
    for (const type of ['warehouse', 'job']) {
      expectSame(`top_resources ${type}`, run(live, 'top_resources', { ...scope(), resource_type: type }), run(mat, 'top_resources', { ...scope(), resource_type: type }), (r) => r.key!);
    }
    const none = { ...scope(), warehouse_id: '', executed_by: '', split_key: '', search: '', status: '' };
    const top = run(live, 'top_queries', none).slice(0, 50);
    const matTop = new Map(run(mat, 'top_queries', none).map((r) => [r.key!, r]));
    for (const r of top) {
      expect(matTop.has(r.key!), `query ${r.key} present`).toBe(true);
      expect(Math.abs(num(r.usd) - num(matTop.get(r.key!)!.usd))).toBeLessThan(0.01);
      expect(matTop.get(r.key!)!.kind).toBe(r.kind);
      expect(matTop.get(r.key!)!.label).toBe(r.label);
    }
    const byWh = { ...none, warehouse_id: top[0].warehouse_id! };
    expectSame('top_queries(warehouse)', run(live, 'top_queries', byWh).slice(0, 40), run(mat, 'top_queries', byWh).slice(0, 40), (r) => r.key!);
  });

  it('table cost and writers match', () => {
    const extra = { ...scope() };
    const l = run(live, 'tables', extra);
    expectSame('tables', l.slice(0, 30), run(mat, 'tables', extra).slice(0, 30).filter((r) => l.some((x) => x.key === r.key)), (r) => r.key!);
    const t = l.find((r) => r.key !== '__more__' && num(r.job_write_usd) + num(r.query_write_usd) > 0);
    if (t) expectSame('table_writers', run(live, 'table_writers', { ...extra, table_name: t.key! }), run(mat, 'table_writers', { ...extra, table_name: t.key! }), (r) => `${r.writer_type}|${r.key}`);
  });
});
