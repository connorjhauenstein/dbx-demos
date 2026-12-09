import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileLoader } from '../../tools/expand-sql';
import type { SqlParam } from '../../tools/run-sql';

export const PARTIALS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'config', 'queries-src', 'partials');
export const load = fileLoader(PARTIALS);
export const num = (v: string | null | undefined) => Number(v ?? 0);

const TYPES: Record<string, SqlParam['type']> = {
  date_from: 'DATE', date_to: 'DATE', discount_pct: 'DOUBLE', storage_usd_per_gb_month: 'DOUBLE',
};

/** Dev-workspace params: last 14 days, a two-level tag hierarchy, default split chain. */
export function devParams(overrides: Record<string, string> = {}): SqlParam[] {
  const day = (offset: number) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);
  const values: Record<string, string> = {
    // End two days back: today's billing keeps landing between the separate queries a test compares.
    date_from: day(15), date_to: day(2),
    workspace_ids: process.env.CE_TEST_WORKSPACE_IDS ?? '*', discount_pct: '0',
    levels_json: JSON.stringify([['cost_function'], ['cost_service']]),
    split_chain_json: JSON.stringify(['tag:cost_function', 'tag:cost_service', 'tag:@@dbt_model_name', 'client_application', 'executed_by']),
    path_json: '[]', product: '', sku: '', basis: 'list', storage_usd_per_gb_month: '0.023',
    ...overrides,
  };
  return Object.entries(values).map(([name, value]) => ({ name, value, type: TYPES[name] ?? 'STRING' }));
}
