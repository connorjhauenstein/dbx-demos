import express from 'express';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { checkQueryScope, installScopeGuard } from '../../server/scope-guard';

const cfg = {
  workspaceIds: ['111', '222'], maxLookbackDays: 90, discountPct: 10, storageUsdPerGbMonth: 0.023,
  queryParams: { workspace_ids: '111,222', levels_json: '[["a"]]', split_chain_json: '["tag:a"]' },
};
const s = (value: string) => ({ __sql_type: 'STRING', value });
const ok = {
  date_from: { __sql_type: 'DATE', value: '2026-10-01' }, date_to: { __sql_type: 'DATE', value: '2026-10-30' },
  workspace_ids: s('111,222'), discount_pct: { __sql_type: 'DOUBLE', value: '0' },
  levels_json: s('[["a"]]'), split_chain_json: s('["tag:a"]'), path_json: s('[]'), product: s(''),
};

describe('checkQueryScope (server-side enforcement of the configured scope)', () => {
  it('accepts the configured scope, a configured subset, and the net discount', () => {
    expect(checkQueryScope(ok, cfg)).toBeNull();
    expect(checkQueryScope({ ...ok, workspace_ids: s('222') }, cfg)).toBeNull();
    expect(checkQueryScope({ ...ok, discount_pct: { __sql_type: 'DOUBLE', value: '10' } }, cfg)).toBeNull();
    expect(checkQueryScope(undefined, cfg)).toBeNull(); // parameterless probe queries
  });
  it.each([
    ['all workspaces', { workspace_ids: s('*') }, /workspace/],
    ['an unconfigured workspace', { workspace_ids: s('111,999') }, /workspace/],
    ['a range longer than max lookback', { date_from: { __sql_type: 'DATE', value: '2021-01-01' } }, /lookback/],
    ['an unparseable date', { date_to: { __sql_type: 'DATE', value: '2026-13-01' } }, /date/],
    ['from after to', { date_from: { __sql_type: 'DATE', value: '2026-11-01' } }, /date/],
    ['different hierarchy levels', { levels_json: s('[["secret_tag"]]') }, /levels/],
    ['a different split chain', { split_chain_json: s('[]') }, /split/],
    ['an arbitrary discount', { discount_pct: { __sql_type: 'DOUBLE', value: '99' } }, /discount/],
    ['an unknown price basis', { basis: { __sql_type: 'STRING', value: 'wholesale' } }, /basis/],
    ['a different storage price', { storage_usd_per_gb_month: { __sql_type: 'DOUBLE', value: '5' } }, /storage/],
  ])('rejects %s', (_label, patch, msg) => {
    expect(checkQueryScope({ ...ok, ...patch }, cfg)).toMatch(msg);
  });
  it('accepts any explicit workspace list when the app is configured for the whole account', () => {
    const all = { ...cfg, workspaceIds: ['*'], queryParams: { ...cfg.queryParams, workspace_ids: '*' } };
    expect(checkQueryScope({ ...ok, workspace_ids: s('*') }, all)).toBeNull();
    expect(checkQueryScope({ ...ok, workspace_ids: s('999') }, all)).toBeNull();
  });
});

describe('installScopeGuard (runs before a router mounted earlier, like AppKit plugins)', () => {
  it('blocks out-of-scope analytics queries and passes in-scope ones', async () => {
    const app = express();
    app.use(express.json());
    const analytics = express.Router();
    analytics.post('/query/:key', (_req, res) => { res.json({ ran: true }); });
    analytics.post('/metric/:key', (_req, res) => { res.json({ ran: true }); });  // AppKit mounts this too
    app.use('/api/analytics', analytics);           // mounted first, as AppKit does
    expect(installScopeGuard(app, cfg)).toBe(true);  // spliced in front of it

    const server = app.listen(0);
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/analytics/query/summary`;
    const post = (parameters: unknown) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ parameters, format: 'JSON_ARRAY' }) });
    try {
      expect((await post(ok)).status).toBe(200);
      const bad = await post({ ...ok, workspace_ids: s('*') });
      expect(bad.status).toBe(400);
      expect((await bad.json()).error).toMatch(/workspace/);
      // Express matches routes case-insensitively, so the guard must too.
      const upper = await fetch(url.replace('/query/', '/QUERY/'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ parameters: { ...ok, workspace_ids: s('*') } }) });
      expect(upper.status).toBe(400);
      // Metric views are not used by this app; the route stays unreachable rather than becoming an unguarded path.
      const metric = await fetch(url.replace('/query/summary', '/metric/anything'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ parameters: { ...ok, workspace_ids: s('*') } }) });
      expect(metric.status).toBe(404);
    } finally {
      server.close();
    }
  });
});
