import { useMemo } from 'react';
import { useCachedQuery } from './useCachedQuery';
import { NO_QUERY_FILTER, topQueriesParams, topResourcesParams, type TopQueriesFilter } from '../../../shared/cost/query-params';
import { useAppConfig } from './config';
import type { NodeRef } from './nodes';
import type { Filters } from './url-state';
import { normalizeRows } from './useChildren';

/** `enabled: false` defers the query (e.g. until the card scrolls into view); the result reads as loading meanwhile, unless it is cached. */
export function useTopResources(f: Filters, type: 'warehouse' | 'job', enabled = true) {
  const cfg = useAppConfig();
  const params = useMemo(() => topResourcesParams(cfg, f, type), [cfg, f.from, f.to, f.ws, f.basis, type]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data, loading, error } = useCachedQuery('top_resources', params, { autoStart: enabled });
  return { rows: useMemo(() => normalizeRows(data), [data]), loading: (loading || !enabled) && data == null, error };
}

export function useTopQueries(f: Filters, filter: TopQueriesFilter = NO_QUERY_FILTER, enabled = true) {
  const cfg = useAppConfig();
  const sig = JSON.stringify(filter);
  const params = useMemo(() => topQueriesParams(cfg, f, filter), [cfg, f.from, f.to, f.ws, f.basis, sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data, loading, error } = useCachedQuery('top_queries', params, { autoStart: enabled });
  return { rows: useMemo(() => normalizeRows(data), [data]), loading: (loading || !enabled) && data == null, error };
}

/** The Explore node that a Top warehouse / Top job row opens (product-grouped view, all products). */
export function resourceNodeForTopRow(type: 'warehouse' | 'job', row: { label: string; raw: Record<string, unknown> }): NodeRef {
  return {
    kind: 'resource', view: 'resource', path: [], product: '',
    workspaceId: String(row.raw.workspace_id ?? ''), resourceType: type, resourceId: String(row.raw.resource_id ?? ''), label: row.label,
  };
}

/** A query row as the parent split node the detail drawer expects (it builds the query-profile link from it). */
export function splitNodeForQueryRow(row: { raw: Record<string, unknown> }): NodeRef {
  return {
    kind: 'split', view: 'resource', path: [], product: '',
    workspaceId: String(row.raw.workspace_id ?? ''), warehouseId: String(row.raw.warehouse_id ?? ''),
    warehouseLabel: String(row.raw.warehouse_name ?? ''), splitKey: String(row.raw.split_key ?? ''),
  };
}
