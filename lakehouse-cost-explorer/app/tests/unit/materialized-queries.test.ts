import { describe, expect, it } from 'vitest';
import { buildAll, MATERIALIZED_OVERRIDES } from '../../tools/build-queries';

const mat = buildAll({ overrides: MATERIALIZED_OVERRIDES, matSchema: 'main.ce' });
const live = buildAll();

describe('materialized query variants', () => {
  it('builds the same set of queries as the reference (system-table) build', () => expect([...mat.keys()]).toEqual([...live.keys()]));

  it('read the hot views from the materialized tables only, never from system tables', () => {
    const hot = ['summary', 'trend', 'tag_children', 'product_children', 'resource_children', 'node_children', 'statement_children', 'top_resources', 'top_queries'];
    for (const f of hot.map((k) => `${k}.sql`)) {
      const sql = mat.get(f)!;
      expect(sql, f).not.toMatch(/system\./);
      expect(sql, f).toMatch(/`main`\.`ce`\.cost_/);
    }
  });

  it('keeps the table views on live lineage / storage, but takes cost from the tables', () => {
    for (const f of ['tables.sql', 'table_writers.sql']) {
      const sql = mat.get(f)!;
      expect(sql).toMatch(/system\.access\.table_lineage/);
      expect(sql).not.toMatch(/system\.billing/);
      expect(sql).not.toMatch(/system\.query/);
      expect(sql).toMatch(/`main`\.`ce`\.cost_lines/);
    }
  });

  it('leaves no placeholder behind', () => {
    for (const [f, sql] of mat) expect(sql, f).not.toMatch(/__MAT_SCHEMA__|\{\{|@include/);
  });

  it('applies the discount when reading, because the tables store list prices', () => {
    expect(mat.get('summary.sql')).toMatch(/1 - CAST\(:discount_pct AS DOUBLE\) \/ 100/);
  });

  it('still references every parameter the client sends, so the request binds cleanly', () => {
    for (const p of ['levels_json', 'split_chain_json']) expect(mat.get('summary.sql')).toMatch(new RegExp(`:${p}`));
  });

  it('leaves the live variants unchanged', () => {
    expect(live.get('summary.sql')).toMatch(/system\.billing\.usage/);
    expect(live.get('summary.sql')).not.toMatch(/cost_reconcile/);
  });

  it('rejects an unsafe schema', () => {
    expect(() => buildAll({ overrides: MATERIALIZED_OVERRIDES, matSchema: 'a.b; DROP TABLE x' })).toThrow(/schema/i);
  });
});
