import { describe, expect, it } from 'vitest';
import { prewarmTargets } from '../../shared/cost/prewarm-targets';
import { runPrewarm, shouldPrewarm } from '../../server/prewarm';
import { childQueryFor, PRODUCT_ROOT, TAG_ROOT } from '../../client/src/data/nodes';

const cfg = (levels: number) => ({
  levels: Array.from({ length: levels }, (_, i) => ({ key: `l${i}`, aliases: [] })),
  defaultLookbackDays: 30, maxLookbackDays: 90, priceBasis: 'list' as const, discountPct: 0, storageUsdPerGbMonth: 0.023,
  queryParams: { workspace_ids: '1', levels_json: '[]', split_chain_json: '[]' },
});
const TODAY = new Date('2026-11-12T15:00:00Z');

describe('prewarmTargets', () => {
  it('warms the default views with the same root query keys the UI uses', () => {
    const keys = prewarmTargets(cfg(2), TODAY).map((t) => t.key);
    expect(keys).toEqual([
      'summary', 'trend', childQueryFor(TAG_ROOT, 2).queryKey, childQueryFor(PRODUCT_ROOT, 2).queryKey, 'tables',
      'summary', 'top_resources', 'top_resources', 'top_queries',   // Overview: prior period, Top warehouses, Top jobs, Top queries
    ]);
    expect(prewarmTargets(cfg(0), TODAY)[2].key).toBe(childQueryFor(TAG_ROOT, 0).queryKey);
  });
  it('uses the default date range the browser computes', () => {
    const body = JSON.parse(prewarmTargets(cfg(2), TODAY)[0].body);
    expect(body.format).toBe('JSON_ARRAY');
    expect(body.parameters.date_from.value).toBe('2026-10-14');
    expect(body.parameters.date_to.value).toBe('2026-11-12');
  });
});

describe('Overview pre-warm bodies', () => {
  const t = prewarmTargets(cfg(2), TODAY);
  it('warms the prior period (equal length, ending the day before the current window)', () => {
    const p = JSON.parse(t[5].body).parameters;
    expect(p.date_from.value).toBe('2026-09-14');
    expect(p.date_to.value).toBe('2026-10-13');
  });
  it('warms the daily chart grouped by tag, its default request', () => {
    expect(JSON.parse(t[1].body).parameters.group_by.value).toBe('tag');
  });
  it('warms top warehouses and jobs with their resource_type', () => {
    expect(JSON.parse(t[6].body).parameters.resource_type.value).toBe('warehouse');
    expect(JSON.parse(t[7].body).parameters.resource_type.value).toBe('job');
  });
  it('warms top queries with every filter empty, in a fixed key order', () => {
    const p = JSON.parse(t[8].body).parameters;
    expect(Object.keys(p).slice(-4)).toEqual(['warehouse_id', 'executed_by', 'split_key', 'search']);
    expect(['warehouse_id', 'executed_by', 'split_key', 'search'].map((k) => p[k].value)).toEqual(['', '', '', '']);
  });
});

describe('runPrewarm', () => {
  const sse = (event: string) => new Response(`id: 1\nevent: ${event}\ndata: {}\n\n`, { status: 200 });
  it('reports success on a result event and failure on an error event, without throwing', async () => {
    const seen: string[] = [];
    const fake = async (url: string | URL | Request) => {
      seen.push(String(url));
      if (String(url).endsWith('/trend')) return sse('error');
      if (String(url).endsWith('/tables')) throw new Error('ECONNREFUSED');
      return sse('result');
    };
    const res = await runPrewarm('http://localhost:8000', prewarmTargets(cfg(1), TODAY), fake as typeof fetch);
    expect(seen[0]).toBe('http://localhost:8000/api/analytics/query/summary');
    expect(res.map((r) => [r.key, r.ok]).slice(0, 5)).toEqual([['summary', true], ['trend', false], ['tag_children', true], ['product_children', true], ['tables', false]]);
    expect(res).toHaveLength(9);
  });
});

describe('shouldPrewarm', () => {
  it('warms only in service-principal mode (OBO caches are per user and the server has no user token)', () => {
    expect(shouldPrewarm({ authMode: 'sp' })).toBe(true);
    expect(shouldPrewarm({ authMode: 'obo' })).toBe(false);
  });
});

import { msUntilNextMinute } from '../../server/prewarm';

describe('msUntilNextMinute (align pre-warm to just after the hourly refresh job)', () => {
  const at = (hh: number, mm: number, ss = 0) => new Date(Date.UTC(2026, 10, 15, hh, mm, ss));
  it('waits until the minute later this hour', () => expect(msUntilNextMinute(at(12, 3, 20), 12)).toBe((8 * 60 + 40) * 1000));
  it('rolls to the next hour when the minute has passed', () => expect(msUntilNextMinute(at(12, 30), 12)).toBe(42 * 60_000));
  it('never returns zero: exactly on the minute waits a full hour', () => expect(msUntilNextMinute(at(12, 12), 12)).toBe(60 * 60_000));
  it('handles minute 0 and the end of the day', () => expect(msUntilNextMinute(at(23, 50), 0)).toBe(10 * 60_000));
});
