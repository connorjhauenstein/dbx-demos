import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runSql, type SqlParam } from '../../tools/run-sql';
import { OUT_DIR } from '../../tools/build-queries';
import { devParams, num } from './helpers';

const q = (key: string, extra: Record<string, string> = {}, overrides: Record<string, string> = {}) => {
  const params: SqlParam[] = [...devParams(overrides), ...Object.entries(extra).map(([name, value]) => ({ name, value, type: 'STRING' as const }))];
  return runSql(readFileSync(join(OUT_DIR, `${key}.sql`), 'utf8'), params);
};
const sum = (rows: Record<string, string | null>[]) => rows.reduce((s, r) => s + num(r.usd), 0);

describe('drill queries reconcile level by level', () => {
  const [summary] = q('summary');
  const total = num(summary.lines_usd);

  it('summary reconciles', () => expect(Math.abs(num(summary.billed_usd) - total)).toBeLessThan(0.01));
  it('tag root sums to total', () => expect(Math.abs(sum(q('tag_children')) - total)).toBeLessThan(0.01));
  it('product root sums to total', () => expect(Math.abs(sum(q('product_children')) - total)).toBeLessThan(0.01));

  it('a tag group equals the sum of its next level and of its resources', () => {
    const top = q('tag_children')[0];
    const path = JSON.stringify([top.key]);
    const next = q('tag_children', {}, { path_json: path });
    expect(Math.abs(sum(next) - num(top.usd))).toBeLessThan(0.01);
    const leafPath = JSON.stringify([top.key, next[0].key]);
    expect(Math.abs(sum(q('resource_children', {}, { path_json: leafPath })) - num(next[0].usd))).toBeLessThan(0.01);
  });

  it('a warehouse equals its split children, and a split child equals its statements', () => {
    const wh = q('resource_children', {}, { product: 'SQL' }).find((r) => r.resource_type === 'warehouse');
    expect(wh).toBeDefined();
    const kids = q('node_children', { workspace_id: wh!.workspace_id!, resource_type: 'warehouse', resource_id: wh!.resource_id! }, { product: 'SQL' });
    expect(Math.abs(sum(kids) - num(wh!.usd))).toBeLessThan(0.01);
    const split = kids.find((k) => k.key !== 'Idle' && k.key !== '__more__');
    if (split) {
      const st = q('statement_children', { workspace_id: wh!.workspace_id!, warehouse_id: wh!.resource_id!, split_key: split.key! }, { product: 'SQL' });
      expect(Math.abs(sum(st) - num(split.usd))).toBeLessThan(0.01);
      expect(st.length).toBeLessThanOrEqual(201);
    }
  });

  it('trend days sum to total', () => expect(Math.abs(sum(q('trend', { group_by: 'tag' })) - total)).toBeLessThan(0.01));
});
