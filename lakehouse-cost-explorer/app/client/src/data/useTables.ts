import { useMemo } from 'react';
import { z } from 'zod';
import { sql } from '@databricks/appkit-ui/js';
import { useCachedQuery } from './useCachedQuery';
import { useAppConfig } from './config';
import { tablesListParams, tablesQueryParams } from '../../../shared/cost/query-params';
import { normalizeRows } from './useChildren';
import type { Filters } from './url-state';

export function useTables(f: Filters) {
  const cfg = useAppConfig();
  const params = useMemo(() => tablesListParams(cfg, f), [cfg, f.from, f.to, f.ws, f.basis]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data, loading, error } = useCachedQuery('tables', params);
  return { rows: useMemo(() => normalizeRows(data), [data]), loading, error };
}

export function useTableWriters(f: Filters, table: string) {
  const cfg = useAppConfig();
  const params = useMemo(() => ({ ...tablesQueryParams(cfg, f), table_name: sql.string(table) }), [cfg, f.from, f.to, f.ws, f.basis, table]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data, loading, error } = useCachedQuery('table_writers', params);
  return { rows: useMemo(() => normalizeRows(data), [data]), loading, error };
}

const Upstream = z.object({
  key: z.string(), feeds: z.string(), depth: z.coerce.number(), usd: z.coerce.number(), write_usd: z.coerce.number(),
  po_usd: z.coerce.number(), monitoring_usd: z.coerce.number(), storage_usd: z.coerce.number(), writers_json: z.unknown(),
});
const Writers = z.array(z.object({ type: z.string(), label: z.string(), usd: z.coerce.number() })).catch([]);
export type UpstreamRow = Omit<z.infer<typeof Upstream>, 'writers_json'> & { writers: z.infer<typeof Writers> };

/** What powers a table: upstream tables in lineage (up to 5 levels), each with its own cost and top writers (table_upstream.sql). */
export function useTableUpstream(f: Filters, table: string) {
  const cfg = useAppConfig();
  const params = useMemo(() => ({ ...tablesQueryParams(cfg, f), table_name: sql.string(table) }), [cfg, f.from, f.to, f.ws, f.basis, table]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data, loading, error } = useCachedQuery('table_upstream', params);
  const rows = useMemo<UpstreamRow[]>(() => (Array.isArray(data) ? data.map((r) => {
    const { writers_json, ...u } = Upstream.parse(r);
    // the analytics route may hand back the JSON column already parsed
    return { ...u, writers: Writers.parse(typeof writers_json === 'string' ? JSON.parse(writers_json) : writers_json ?? []) };
  }) : []), [data]);
  return { rows, loading, error };
}
