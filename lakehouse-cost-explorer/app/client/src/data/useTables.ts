import { useMemo } from 'react';
import { sql } from '@databricks/appkit-ui/js';
import { useCachedQuery } from './useCachedQuery';
import { useAppConfig } from './config';
import { tablesQueryParams } from '../../../shared/cost/query-params';
import { normalizeRows } from './useChildren';
import type { Filters } from './url-state';

export function useTables(f: Filters) {
  const cfg = useAppConfig();
  const params = useMemo(() => tablesQueryParams(cfg, f), [cfg, f.from, f.to, f.ws, f.basis]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data, loading, error } = useCachedQuery('tables', params);
  return { rows: useMemo(() => normalizeRows(data), [data]), loading, error };
}

export function useTableWriters(f: Filters, table: string) {
  const cfg = useAppConfig();
  const params = useMemo(() => ({ ...tablesQueryParams(cfg, f), table_name: sql.string(table) }), [cfg, f.from, f.to, f.ws, f.basis, table]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data, loading, error } = useCachedQuery('table_writers', params);
  return { rows: useMemo(() => normalizeRows(data), [data]), loading, error };
}
