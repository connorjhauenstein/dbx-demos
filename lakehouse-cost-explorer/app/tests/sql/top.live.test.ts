import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runSql } from '../../tools/run-sql';
import { OUT_DIR } from '../../tools/build-queries';
import { devParams, num } from './helpers';

const run = (key: string, extra: Record<string, string>, overrides: Record<string, string> = {}) =>
  runSql(readFileSync(join(OUT_DIR, `${key}.sql`), 'utf8'),
    [...devParams(overrides), ...Object.entries(extra).map(([name, value]) => ({ name, value, type: 'STRING' as const }))]);

const NO_FILTER = { warehouse_id: '', executed_by: '', split_key: '', search: '', status: '' };
const KINDS = ['dbt', 'dashboard', 'genie', 'sql_editor', 'notebook', 'job', 'other'];

describe('top_queries', () => {
  const rows = run('top_queries', NO_FILTER);

  it('is capped at 200 and sorted by cost descending', () => {
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThanOrEqual(200);
    const usd = rows.map((r) => num(r.usd));
    expect([...usd].sort((a, b) => b - a)).toEqual(usd);
  });
  it('classifies every row into a known kind', () => {
    for (const r of rows) expect(KINDS).toContain(r.kind);
  });
  it('narrows by warehouse', () => {
    const wh = rows[0].warehouse_id!;
    const narrowed = run('top_queries', { ...NO_FILTER, warehouse_id: wh });
    expect(narrowed.length).toBeGreaterThan(0);
    for (const r of narrowed) expect(r.warehouse_id).toBe(wh);
  });
  it('treats search text literally (a lone % must not match everything)', () => {
    const pct = run('top_queries', { ...NO_FILTER, search: '%' });
    expect(pct.length).toBeLessThan(rows.length);
  });
  it('returns an empty list, not an error, when nothing matches', () => {
    expect(run('top_queries', { ...NO_FILTER, executed_by: 'nobody@example.invalid' })).toEqual([]);
  });
});

describe('top_resources', () => {
  it.each(['warehouse', 'job'])('%s rows match resource_children totals', (type) => {
    const top = run('top_resources', { resource_type: type });
    expect(top.length).toBeGreaterThan(0);
    expect(top.length).toBeLessThanOrEqual(10);
    const all = run('resource_children', {});   // all products, so mixed-product resources total the same
    const first = top[0];
    const match = all.find((r) => r.key === first.key && r.resource_type === type);
    if (match) expect(Math.abs(num(match.usd) - num(first.usd))).toBeLessThan(0.01);
  });
});
