import { describe, expect, it } from 'vitest';
import { FRESH_MS, inflightParams, isFresh } from '../../server/inflight';

const cfg = { discountPct: 12, queryParams: { workspace_ids: '1,2', levels_json: '[["a"]]', split_chain_json: '["tag:a"]' } };
const NOW = Date.parse('2026-12-07T21:00:00Z');

describe('shared not-yet-billed estimate', () => {
  it('is reused for 30 minutes, then refreshed', () => {
    expect(isFresh(null, NOW)).toBe(false);                       // never computed
    expect(isFresh(NOW - 29 * 60_000, NOW)).toBe(true);
    expect(isFresh(NOW - FRESH_MS, NOW)).toBe(false);
  });
  it('fills exactly the parameters the query declares, from the app config (14 days of history, list basis)', () => {
    const sqlText = '-- @param date_from DATE\n-- @param date_to DATE\n-- @param workspace_ids STRING\n-- @param discount_pct DOUBLE\nSELECT 1';
    expect(inflightParams(sqlText, cfg, NOW)).toEqual([
      { name: 'date_from', type: 'DATE', value: '2026-11-24' }, { name: 'date_to', type: 'DATE', value: '2026-12-07' },
      { name: 'workspace_ids', type: 'STRING', value: '1,2' }, { name: 'discount_pct', type: 'DOUBLE', value: '12' },
    ]);
  });
  it('refuses a parameter it does not know how to fill', () => {
    expect(() => inflightParams('-- @param mystery STRING\nSELECT 1', cfg, NOW)).toThrow(/mystery/);
  });
});
