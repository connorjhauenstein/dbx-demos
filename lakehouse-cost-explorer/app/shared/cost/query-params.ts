// AppKit's analytics route caches on JSON.stringify(parameters), so key order and marker shape
// must be identical between the browser hooks and the server cache warmer. Both use these builders.
//
// Markers are built locally (same {__sql_type, value} shape as @databricks/appkit-ui's `sql`, parity is
// unit-tested) so the deployed server does not need the UI library at runtime.
export const marker = {
  date(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`date marker expects YYYY-MM-DD, got: ${value}`);
    return { __sql_type: 'DATE' as const, value };
  },
  string(value: string) {
    return { __sql_type: 'STRING' as const, value };
  },
  double(value: number) {
    if (!Number.isFinite(value)) throw new Error(`double marker expects a finite number, got: ${value}`);
    return { __sql_type: 'DOUBLE' as const, value: value.toString() };
  },
};
const sql = marker;

export type ParamConfig = {
  discountPct: number;
  tableOwnerTag: string;
  queryParams: { workspace_ids: string; levels_json: string; split_chain_json: string };
};
export type ParamFilters = { from: string; to: string; ws: string; basis: 'list' | 'net' };
export type ParamScope = { path: string[]; product: string; sku?: string; extra: Record<string, string> };

export function baseQueryParams(cfg: ParamConfig, f: ParamFilters) {
  return {
    date_from: sql.date(f.from),
    date_to: sql.date(f.to),
    workspace_ids: sql.string(f.ws || cfg.queryParams.workspace_ids),
    basis: sql.string(f.basis),
    discount_pct: sql.double(f.basis === 'net' ? cfg.discountPct : 0),
    levels_json: sql.string(cfg.queryParams.levels_json),
    split_chain_json: sql.string(cfg.queryParams.split_chain_json),
  };
}

/** Where in the tree a query looks: tag path, product, and SKU ('' = all). */
export const scopeQueryParams = (path: string[], product: string, sku = '') => ({
  path_json: sql.string(JSON.stringify(path)),
  product: sql.string(product),
  sku: sql.string(sku),
});

export function childQueryParams(cfg: ParamConfig, f: ParamFilters, s: ParamScope) {
  return {
    ...baseQueryParams(cfg, f),
    ...scopeQueryParams(s.path, s.product, s.sku ?? ''),
    ...Object.fromEntries(Object.entries(s.extra).map(([k, v]) => [k, sql.string(v)])),
  };
}

export function tablesQueryParams(cfg: ParamConfig, f: ParamFilters) {
  return { ...baseQueryParams(cfg, f), ...scopeQueryParams([], '') };
}

/** The Tables page list, which also shows each table's cost owner. */
export function tablesListParams(cfg: ParamConfig, f: ParamFilters) {
  return { ...tablesQueryParams(cfg, f), table_owner_tag: sql.string(cfg.tableOwnerTag) };
}

export function topResourcesParams(cfg: ParamConfig, f: ParamFilters, resourceType: 'warehouse' | 'job') {
  return { ...baseQueryParams(cfg, f), ...scopeQueryParams([], ''), resource_type: sql.string(resourceType) };
}

/** `status`: '' = any, else FINISHED / FAILED / CANCELED. */
export type TopQueriesFilter = { warehouse_id: string; executed_by: string; split_key: string; search: string; status: string };
export const NO_QUERY_FILTER: TopQueriesFilter = { warehouse_id: '', executed_by: '', split_key: '', search: '', status: '' };

export function topQueriesParams(cfg: ParamConfig, f: ParamFilters, q: TopQueriesFilter) {
  return {
    ...baseQueryParams(cfg, f),
    ...scopeQueryParams([], ''),
    warehouse_id: sql.string(q.warehouse_id),
    executed_by: sql.string(q.executed_by),
    split_key: sql.string(q.split_key),
    search: sql.string(q.search),
    status: sql.string(q.status),
  };
}

export type TrendGroupBy = 'tag' | 'product';

/** Daily cost per group: by the first tag level ('tag') or by product, optionally within one product ('' = all). */
export function trendQueryParams(cfg: ParamConfig, f: ParamFilters, groupBy: TrendGroupBy, product = '') {
  return { ...baseQueryParams(cfg, f), ...scopeQueryParams([], product), group_by: sql.string(groupBy) };
}
