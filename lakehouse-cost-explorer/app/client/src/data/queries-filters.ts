export type QueriesFilters = { warehouse: string; user: string; split: string; q: string; status: string };

export const EMPTY_QUERIES_FILTERS: QueriesFilters = { warehouse: '', user: '', split: '', q: '', status: '' };

export function parseQueriesFilters(sp: URLSearchParams): QueriesFilters {
  return {
    warehouse: sp.get('wh') ?? '',
    user: sp.get('by') ?? '',
    split: sp.get('split') ?? '',
    q: sp.get('q') ?? '',
    status: sp.get('status') ?? '',
  };
}

/** Query params for top_queries; an empty string means "all". */
export function queriesFiltersToParams(f: QueriesFilters) {
  return { warehouse_id: f.warehouse, executed_by: f.user, split_key: f.split, search: f.q, status: f.status };
}

/** URL query-string fragment (without the leading ?) for the filters that are set. */
export function queriesFiltersToSearch(f: QueriesFilters): string {
  const sp = new URLSearchParams();
  if (f.warehouse) sp.set('wh', f.warehouse);
  if (f.user) sp.set('by', f.user);
  if (f.split) sp.set('split', f.split);
  if (f.q) sp.set('q', f.q);
  if (f.status) sp.set('status', f.status);
  return sp.toString();
}
