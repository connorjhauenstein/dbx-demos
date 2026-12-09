import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runSql } from '../../tools/run-sql';
import { OUT_DIR } from '../../tools/build-queries';
import { devParams, num } from './helpers';

const day = (o: number) => new Date(Date.now() - o * 86_400_000).toISOString().slice(0, 10);
const run = (key: string, extra: Record<string, string> = {}, overrides: Record<string, string> = {}) =>
  runSql(readFileSync(join(OUT_DIR, `${key}.sql`), 'utf8'),
    [...devParams(overrides), ...Object.entries(extra).map(([name, value]) => ({ name, value, type: 'STRING' as const }))]);

describe('tables', () => {
  const rows = run('tables');

  it('total = sum of components for every row', () => {
    for (const r of rows.filter((x) => x.key !== '__more__')) {
      const parts = num(r.query_write_usd) + num(r.job_write_usd) + num(r.pipeline_write_usd) + num(r.po_usd) + num(r.storage_usd);
      expect(Math.abs(parts - num(r.usd))).toBeLessThan(1e-6);
    }
  });

  it('includes tables whose only cost is storage (large cold tables are often the most expensive)', () => {
    const storageOnly = rows.filter((r) => r.key !== '__more__' && num(r.storage_usd) > 0
      && num(r.query_write_usd) + num(r.job_write_usd) + num(r.pipeline_write_usd) + num(r.po_usd) === 0);
    expect(storageOnly.length).toBeGreaterThan(0);
  });

  it('keeps the capped remainder row last', () => {
    const i = rows.findIndex((r) => r.key === '__more__');
    if (i >= 0) expect(i).toBe(rows.length - 1);
  });

  it('storage $ = GB × rate × days/30', () => {
    const withGb = rows.find((r) => num(r.gb) > 0);
    if (withGb) expect(num(withGb.storage_usd)).toBeCloseTo(num(withGb.gb) * 0.023 * 14 / 30, 6);
  });

  // Set CE_TEST_TWO_WRITER_TABLE to a catalog.schema.table that two different jobs wrote to in the last two days.
  it.skipIf(!process.env.CE_TEST_TWO_WRITER_TABLE)('a table written by two jobs lists both writers', () => {
    const writers = run('table_writers', { table_name: process.env.CE_TEST_TWO_WRITER_TABLE! }, { date_from: day(2), date_to: day(0) });
    expect(writers.filter((w) => w.writer_type === 'job').length).toBeGreaterThanOrEqual(2);
  });
});
