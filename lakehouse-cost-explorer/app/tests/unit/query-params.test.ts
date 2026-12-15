import { describe, expect, it } from 'vitest';
import { baseQueryParams, childQueryParams, tablesQueryParams, tablesListParams } from '../../shared/cost/query-params';

const cfg = {
  discountPct: 12, tableOwnerTag: '',
  queryParams: { workspace_ids: '1,2', levels_json: '[["a"]]', split_chain_json: '["tag:a"]' },
};
const f = { from: '2026-10-14', to: '2026-11-12', ws: '', basis: 'list' as const };

describe('shared query params (cache keys depend on exact JSON)', () => {
  it('serializes base params in a fixed key order with typed markers', () => {
    expect(JSON.stringify(baseQueryParams(cfg, f))).toBe(JSON.stringify({
      date_from: { __sql_type: 'DATE', value: '2026-10-14' }, date_to: { __sql_type: 'DATE', value: '2026-11-12' },
      workspace_ids: { __sql_type: 'STRING', value: '1,2' }, basis: { __sql_type: 'STRING', value: 'list' }, discount_pct: { __sql_type: 'DOUBLE', value: '0' },
      levels_json: { __sql_type: 'STRING', value: '[["a"]]' }, split_chain_json: { __sql_type: 'STRING', value: '["tag:a"]' },
    }));
  });
  it('applies the discount only for net basis and narrows to one workspace', () => {
    const p = baseQueryParams(cfg, { ...f, basis: 'net', ws: '2' });
    expect(p.basis.value).toBe('net');
    expect(p.discount_pct.value).toBe('12');
    expect(p.workspace_ids.value).toBe('2');
  });
  it('orders child params base, then scope, then extra', () => {
    expect(Object.keys(childQueryParams(cfg, f, { path: ['x'], product: '', extra: { resource_type: 'job', resource_id: 'j' } })))
      .toEqual(['date_from', 'date_to', 'workspace_ids', 'basis', 'discount_pct', 'levels_json', 'split_chain_json', 'path_json', 'product', 'sku', 'resource_type', 'resource_id']);
  });
  it('sends no storage price: storage dollars only come from the cloud bill', () => {
    expect(tablesQueryParams(cfg, f)).not.toHaveProperty('storage_usd_per_gb_month');
    expect(tablesListParams(cfg, f).table_owner_tag).toEqual({ __sql_type: 'STRING', value: '' });
  });
});

describe('local SQL markers match @databricks/appkit-ui sql byte-for-byte (cache keys)', () => {
  it('date, string and double', async () => {
    const { sql } = await import('@databricks/appkit-ui/js');
    const { marker } = await import('../../shared/cost/query-params');
    for (const d of ['2026-01-01', '2026-11-12']) expect(JSON.stringify(marker.date(d))).toBe(JSON.stringify(sql.date(d)));
    for (const s of ['', 'x', '[["a"]]', 'R&D, "EMEA"']) expect(JSON.stringify(marker.string(s))).toBe(JSON.stringify(sql.string(s)));
    for (const n of [0, 12, 0.023, 1e-7, 123456.75]) expect(JSON.stringify(marker.double(n))).toBe(JSON.stringify(sql.double(n)));
  });
  it('rejects malformed dates and non-finite numbers like appkit-ui does', async () => {
    const { marker } = await import('../../shared/cost/query-params');
    expect(() => marker.date('2026-1-1')).toThrow();
    expect(() => marker.double(Number.NaN)).toThrow();
  });
});
