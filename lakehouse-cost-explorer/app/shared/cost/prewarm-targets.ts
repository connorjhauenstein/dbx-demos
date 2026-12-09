import { clampRange, priorRange } from './range';
import {
  baseQueryParams, childQueryParams, NO_QUERY_FILTER, scopeQueryParams, tablesQueryParams, topQueriesParams, topResourcesParams, trendQueryParams, type ParamConfig,
} from './query-params';

export type WarmConfig = ParamConfig & {
  levels: unknown[];
  defaultLookbackDays: number;
  maxLookbackDays: number;
  priceBasis: 'list' | 'net';
};
export type WarmTarget = { key: string; body: string };

/** The queries a first visit to the Overview, Explore and Tables screens issues, with byte-identical request bodies. */
export function prewarmTargets(cfg: WarmConfig, today = new Date()): WarmTarget[] {
  const { from, to } = clampRange(null, null, cfg.defaultLookbackDays, cfg.maxLookbackDays, today);
  const f = { from, to, ws: '', basis: cfg.priceBasis };
  const body = (parameters: object) => JSON.stringify({ parameters, format: 'JSON_ARRAY' });
  const root = { path: [], product: '', extra: {} };
  return [
    { key: 'summary', body: body({ ...baseQueryParams(cfg, f), ...scopeQueryParams([], '') }) },
    { key: 'trend', body: body(trendQueryParams(cfg, f, 'tag')) },   // Daily spend (Total and By tag share this request)
    // mirrors childQueryFor(TAG_ROOT) / childQueryFor(PRODUCT_ROOT) in client/src/data/nodes.ts (parity is unit-tested)
    { key: cfg.levels.length > 0 ? 'tag_children' : 'resource_children', body: body(childQueryParams(cfg, f, root)) },
    { key: 'product_children', body: body(childQueryParams(cfg, f, root)) },
    { key: 'tables', body: body(tablesQueryParams(cfg, f)) },
    // Overview: prior-period summary (for "vs prior"), Top warehouses, Top jobs, Top queries
    { key: 'summary', body: body({ ...baseQueryParams(cfg, { ...f, ...priorRange(from, to) }), ...scopeQueryParams([], '') }) },
    { key: 'top_resources', body: body(topResourcesParams(cfg, f, 'warehouse')) },
    { key: 'top_resources', body: body(topResourcesParams(cfg, f, 'job')) },
    { key: 'top_queries', body: body(topQueriesParams(cfg, f, NO_QUERY_FILTER)) },
  ];
}
