import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { DailySpendChart, type DailyMode } from '../components/DailySpendChart';
import { DetailDrawer, type Leaf } from '../components/DetailDrawer';
import { KpiCard } from '../components/KpiCard';
import { SummaryBarView } from '../components/SummaryBar';
import { TopListCard, type TopRow } from '../components/TopListCard';
import { useAppConfig } from '../data/config';
import { dayLabel } from '../data/overview';
import { productLabel, resourceName, runLabel } from '../data/labels';
import { useFilters, useSelectedDay, type Filters } from '../data/url-state';
import { useOpenInExplore, warehouseNodeForQuery } from '../data/useExplore';
import { useDaily, useOverview } from '../data/useOverview';
import { updatedAgo, useInflight } from '../data/useInflight';
import { InflightDrawer } from '../components/InflightDrawer';
import { isoDay } from '../data/url-state';
import { useSummary } from '../data/useSummary';
import { resourceNodeForTopRow, splitNodeForQueryRow, useTopQueries, useTopResources } from '../data/useTop';
import { useFailedRuns } from '../data/useFailedRuns';
import { usd } from '../lib/format';
import { useInView } from '../lib/lazy';
import type { ChildRow } from '../data/nodes';

const toTopRows = (rows: ChildRow[], type = ''): TopRow[] =>
  rows.map((r) => {
    const n = resourceName(type, r.label, r.raw.resource_id);
    return { key: r.key, label: n.text, tail: n.tail, hint: n.hint, usd: r.usd, share: Number(r.raw.share ?? 0) };
  });

const STATE: Record<string, string> = { FAILED: 'failed', ERROR: 'error', TIMED_OUT: 'timed out', CANCELLED: 'cancelled' };

/** Failed runs as list rows: the job, then how and when the run ended. */
const failedRows = (rows: ChildRow[]): TopRow[] => rows.map((r) => {
  const n = resourceName('job', r.label, r.raw.resource_id);
  const when = runLabel(String((r.raw.run_id as string | null) ?? ''), r.raw.run_start).text;
  return {
    key: r.key, label: n.text, usd: r.usd, share: 0,
    tail: `${STATE[String(r.raw.result_state as string)] ?? 'did not succeed'} · ${when}`,
    hint: `${n.text}: run ${String(r.raw.run_id as string)} ${STATE[String(r.raw.result_state as string)] ?? ''} (${String(r.raw.termination_code as string)}) after ${String(r.raw.minutes as string)} min`,
  };
});

export function OverviewPage() {
  const cfg = useAppConfig();
  const openNode = useOpenInExplore();
  const [filters] = useFilters();
  const [day, setDay] = useSelectedDay(filters);
  // A clicked day narrows everything except the daily chart, which keeps the full range so the day can be changed.
  const scoped = useMemo<Filters>(() => (day ? { ...filters, from: day, to: day, days: 1 } : filters), [filters, day]);
  const [leaf, setLeaf] = useState<Leaf | null>(null);
  const [showInflight, setShowInflight] = useState(false);
  // Work billing has not caught up with yet (always "now", whatever range is shown); drawn on today's bar when today is in range.
  const inflight = useInflight(filters);
  const today = isoDay(new Date());
  const [sp, setSp] = useSearchParams();
  const tagLevel = cfg.levels[0]?.key;
  const mode: DailyMode = sp.get('stack') === 'tag' && tagLevel ? 'tag' : 'total';
  const setParam = (k: string, v: string | null) => setSp((prev) => { const n = new URLSearchParams(prev); if (v) n.set(k, v); else n.delete(k); return n; });
  const setMode = (m: DailyMode) => setParam('stack', m === 'total' ? null : m);
  // Clicking a product in "By product" scopes the daily chart to it (?prod=); clicking it again, or the chip, clears it.
  const product = sp.get('prod') ?? '';
  const toggleProduct = (key: string) => setParam('prod', key === product ? null : key);
  const daily = useDaily(filters, 'tag', product);
  // the estimate is not split by product, so it is only drawn on the unscoped chart
  const estimate = !product && filters.to >= today && inflight.total > 0 ? { day: today, usd: inflight.total } : null;
  const full = useSummary(filters); // freshness is about the data, not the clicked day
  const o = useOverview(scoped);
  // The Top lists sit below the fold on most screens: their queries start when the row scrolls into view.
  const [topRef, topVisible] = useInView<HTMLDivElement>();
  const warehouses = useTopResources(scoped, 'warehouse', topVisible);
  const jobs = useTopResources(scoped, 'job', topVisible);
  const queries = useTopQueries(scoped, undefined, topVisible);
  const failed = useFailedRuns(scoped, topVisible);

  const openInExplore = (type: 'warehouse' | 'job', row: ChildRow) => openNode(resourceNodeForTopRow(type, row), day);
  const period = day ? dayLabel(day) : `${filters.days} days`;
  const { kpis } = o;
  const grid = (cols: string): React.CSSProperties => ({ display: 'grid', gap: 20, gridTemplateColumns: cols });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0 }}>
      <div className="landscape">
        <KpiCard label={`Total spend · ${period}`} value={kpis.total ? usd(kpis.total.value) : null} change={kpis.total?.change} priorLabel={day ? 'prior day' : undefined}
          loading={o.summary.loading} error={o.summary.error} />
        <KpiCard label="Shared-warehouse idle time" value={kpis.idle ? usd(kpis.idle.value) : null}
          hint={kpis.idle ? `${(kpis.idle.shareOfTotal * 100).toFixed(1)}% of spend` : undefined} loading={o.summary.loading} error={o.summary.error} />
        {o.showUntagged && (
          <KpiCard label="Not covered by your tags" value={kpis.untagged ? `${(kpis.untagged.share * 100).toFixed(1)}%` : null}
            hint={kpis.untagged ? `${usd(kpis.untagged.value)} has no ${cfg.levels[0]?.key ?? 'tag'}` : undefined} loading={o.products.loading} />
        )}
        <KpiCard label="Biggest product" text value={kpis.topProduct?.label ?? null}
          hint={kpis.topProduct ? `${usd(kpis.topProduct.value)} · ${(kpis.topProduct.share * 100).toFixed(0)}%` : undefined}
          loading={o.products.loading} error={o.products.error} />
        <KpiCard label="Not yet billed" badge="Estimated" value={usd(inflight.total)}
          hint={`${inflight.since ? `since ${inflight.since.slice(11, 16)} UTC · ` : 'billing is up to date · '}${inflight.refreshing && inflight.computedAt !== null ? 'refreshing…' : updatedAgo(inflight.computedAt)}`}
          loading={inflight.loading && inflight.rows.length === 0} error={inflight.error} onClick={() => setShowInflight(true)} />
      </div>
      <SummaryBarView summary={o.summary.summary && { ...o.summary.summary, billed_through: full.summary?.billed_through ?? o.summary.summary.billed_through }}
        loading={o.summary.loading} error={o.summary.error} />

      <div style={grid('minmax(0, 2fr) minmax(0, 1fr)')}>
        <DailySpendChart data={daily.daily} stacked={daily.stacked} estimate={estimate} mode={mode} onModeChange={setMode} tagLabel={tagLevel}
          product={product ? productLabel(product) : null} onClearProduct={() => setParam('prod', null)}
          loading={daily.loading} error={daily.error} selectedDay={day} onSelectDay={setDay} />
        <TopListCard title="By product" subtitle={`${period} · click to focus the daily chart`} slots={7} rows={o.productShares} loading={o.products.loading} error={o.products.error}
          selectedKey={product || null} onRowClick={(r) => { if (r.key !== '__other__') toggleProduct(r.key); }} />
      </div>

      <div ref={topRef} style={grid('repeat(auto-fit, minmax(300px, 1fr))')}>
        <TopListCard title="Top warehouses" subtitle="Click to see who and what drove the cost" rows={toTopRows(warehouses.rows, 'warehouse')}
          loading={warehouses.loading} error={warehouses.error}
          onRowClick={(r) => { const row = warehouses.rows.find((x) => x.key === r.key); if (row) openInExplore('warehouse', row); }} />
        <TopListCard title="Top jobs" rows={toTopRows(jobs.rows, 'job')} loading={jobs.loading} error={jobs.error}
          onRowClick={(r) => { const row = jobs.rows.find((x) => x.key === r.key); if (row) openInExplore('job', row); }} />
        <TopListCard title="Most expensive queries" subtitle="Cost per query (Databricks attributed where available)" rows={toTopRows(queries.rows.slice(0, 5))}
          loading={queries.loading} error={queries.error}
          onRowClick={(r) => { const row = queries.rows.find((x) => x.key === r.key); if (row) setLeaf({ row, parent: splitNodeForQueryRow(row) }); }} />
        <TopListCard title="Failed runs" emptyText="No failed or cancelled job runs in this range."
          subtitle={failed.totals.failed_runs ? `${usd(failed.totals.failed_usd ?? 0)} on ${failed.totals.failed_runs} failed runs${failed.totals.cancelled_usd ? ` · ${usd(failed.totals.cancelled_usd)} cancelled` : ''}` : 'Job runs that did not succeed'}
          rows={failedRows(failed.rows)} loading={failed.loading} error={failed.error}
          onRowClick={(r) => { const row = failed.rows.find((x) => x.key === r.key); if (row) openInExplore('job', row); }} />
      </div>
      <InflightDrawer open={showInflight} rows={inflight.rows} total={inflight.total} since={inflight.since} computedAt={inflight.computedAt} refreshing={inflight.refreshing} onClose={() => setShowInflight(false)} />
      <DetailDrawer leaf={leaf} host={cfg.workspaceHost} onClose={() => setLeaf(null)}
        onOpenInExplore={(l) => { setLeaf(null); openNode(warehouseNodeForQuery(l.row.raw), day); }} />
    </div>
  );
}
