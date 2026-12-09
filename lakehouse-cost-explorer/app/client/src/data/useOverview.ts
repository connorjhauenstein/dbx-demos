import { useMemo } from 'react';
import { z } from 'zod';
import { useCachedQuery } from './useCachedQuery';
import { trendQueryParams, type TrendGroupBy } from '../../../shared/cost/query-params';
import { useAppConfig } from './config';
import { productLabel } from './labels';
import { changePct, dailyTotals, priorRange, topWithOther, type Change } from './overview';
import { PRODUCT_ROOT, TAG_ROOT } from './nodes';
import { pivotTrend } from './trend';
import type { Filters } from './url-state';
import { useChildren } from './useChildren';
import { useSummary } from './useSummary';

const TrendRow = z.object({ day: z.string(), series: z.string(), usd: z.coerce.number() });

/**
 * Daily spend over the full range (never narrowed by the selected day): the per-day total, plus the same days
 * pivoted into stacked series by the first tag level or by product. Total and 'tag' share one request.
 */
export function useDaily(f: Filters, groupBy: TrendGroupBy, product = '') {
  const cfg = useAppConfig();
  const { from, to, ws, basis } = f;
  const range = useMemo(() => ({ from, to, ws, basis }), [from, to, ws, basis]);
  const params = useMemo(() => trendQueryParams(cfg, range, groupBy, product), [cfg, range, groupBy, product]);
  const { data, loading, error } = useCachedQuery('trend', params);
  return useMemo(() => {
    const rows = Array.isArray(data) ? data.map((r: unknown) => TrendRow.parse(r)) : [];
    const named = groupBy === 'product' ? rows.map((r) => (r.series === 'Other' ? r : { ...r, series: productLabel(r.series) })) : rows;
    return { daily: dailyTotals(rows), stacked: pivotTrend(named), loading, error };
  }, [data, groupBy, loading, error]);
}

export type OverviewKpis = {
  total: { value: number; change: Change } | null;
  idle: { value: number; shareOfTotal: number } | null;
  untagged: { value: number; share: number } | null; // null when no hierarchy levels are configured
  topProduct: { label: string; value: number; share: number } | null;
};

/** Everything the Overview screen shows besides the Top lists and the daily chart. Each part carries its own loading/error. */
export function useOverview(f: Filters) {
  const cfg = useAppConfig();
  const prior = useMemo<Filters>(() => ({ ...f, ...priorRange(f.from, f.to) }), [f]);
  const cur = useSummary(f);
  const prev = useSummary(prior);
  const products = useChildren(PRODUCT_ROOT, f);
  const groups = useChildren(TAG_ROOT, f);

  const total = cur.summary?.billed_usd ?? 0;
  const kpis: OverviewKpis = {
    total: cur.summary ? { value: total, change: changePct(total, prev.summary ? prev.summary.billed_usd : null) } : null,
    idle: cur.summary ? { value: cur.summary.idle_usd, shareOfTotal: total > 0 ? cur.summary.idle_usd / total : 0 } : null,
    untagged: cfg.levels.length === 0 || groups.loading ? null : (() => {
      const row = groups.rows.find((r) => r.key === '(untagged)');
      return { value: row?.usd ?? 0, share: total > 0 ? (row?.usd ?? 0) / total : 0 };
    })(),
    topProduct: products.rows[0] ? { label: productLabel(products.rows[0].label), value: products.rows[0].usd, share: total > 0 ? products.rows[0].usd / total : 0 } : null,
  };
  return {
    kpis,
    summary: cur,
    productShares: topWithOther(products.rows.map((r) => ({ key: r.key, label: productLabel(r.label), usd: r.usd })), 6),
    products,
    showUntagged: cfg.levels.length > 0,
  };
}
