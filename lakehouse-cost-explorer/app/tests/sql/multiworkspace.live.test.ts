import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runSql, type SqlParam } from '../../tools/run-sql';
import { OUT_DIR } from '../../tools/build-queries';
import { devParams, num } from './helpers';

// Two real workspaces, one settled day: product-level resources (e.g. NETWORKING) exist in both.
const day = (o: number) => new Date(Date.now() - o * 86_400_000).toISOString().slice(0, 10);
// Set CE_TEST_WORKSPACE_IDS to two workspace ids (comma-separated); the suite is skipped otherwise.
const WS_IDS = process.env.CE_TEST_WORKSPACE_IDS ?? '';
const TWO_WS = { workspace_ids: WS_IDS, date_from: day(3), date_to: day(3) };
const q = (key: string, extra: Record<string, string> = {}, overrides: Record<string, string> = {}) =>
  runSql(readFileSync(join(OUT_DIR, `${key}.sql`), 'utf8'),
    [...devParams({ ...TWO_WS, ...overrides }), ...Object.entries(extra).map(([name, value]) => ({ name, value, type: 'STRING' as const })) as SqlParam[]]);
const sum = (rows: Record<string, string | null>[]) => rows.reduce((s, r) => s + num(r.usd), 0);

describe.skipIf(WS_IDS.split(',').length < 2)('multiple workspaces', () => {
  const resources = q('resource_children', {}, { product: 'NETWORKING' }).filter((r) => r.key !== '__more__');

  it('gives every resource row a unique key', () => {
    const keys = resources.map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(resources.map((r) => r.workspace_id)).size).toBeGreaterThan(1);
  });

  it("drills a resource to its own workspace's children only (children sum to the parent)", () => {
    for (const r of resources.slice(0, 3)) {
      const kids = q('node_children', { workspace_id: r.workspace_id!, resource_type: r.resource_type!, resource_id: r.resource_id! }, { product: 'NETWORKING' });
      expect(Math.abs(sum(kids) - num(r.usd))).toBeLessThan(0.01);
    }
  });
});
