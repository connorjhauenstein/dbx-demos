import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { DetailDrawer, type Leaf } from '../components/DetailDrawer';
import { QueriesTable } from '../components/QueriesTable';
import { useAppConfig } from '../data/config';
import { idTail, labelForSplitKey } from '../data/labels';
import { isPrincipalId, usePrincipalNames } from '../data/usePrincipals';
import type { ChildRow } from '../data/nodes';
import { EMPTY_QUERIES_FILTERS, parseQueriesFilters, queriesFiltersToParams, queriesFiltersToSearch, type QueriesFilters } from '../data/queries-filters';
import { useFilters } from '../data/url-state';
import { useOpenInExplore, warehouseNodeForQuery } from '../data/useExplore';
import { NO_QUERY_FILTER } from '../../../shared/cost/query-params';
import { splitNodeForQueryRow, useTopQueries } from '../data/useTop';

const ALL = '__all__';
const STATUSES: [string, string][] = [['FINISHED', 'Finished'], ['FAILED', 'Failed'], ['CANCELED', 'Canceled']];
const distinct = (rows: ChildRow[], pick: (r: ChildRow) => [string, string] | null) =>
  [...new Map(rows.map(pick).filter((x): x is [string, string] => !!x && x[0] !== '')).entries()].sort((a, b) => a[1].localeCompare(b[1]));

export function QueriesPage() {
  const cfg = useAppConfig();
  const [filters] = useFilters();
  const [sp, setSp] = useSearchParams();
  const qf = useMemo(() => parseQueriesFilters(sp), [sp]);
  const [text, setText] = useState(qf.q);
  const [leaf, setLeaf] = useState<Leaf | null>(null);
  const openInExplore = useOpenInExplore();

  const setFilters = (next: QueriesFilters) => setSp((prev) => {
    const out = new URLSearchParams(prev);
    for (const k of ['wh', 'by', 'split', 'q', 'status']) out.delete(k);
    new URLSearchParams(queriesFiltersToSearch(next)).forEach((v, k) => out.set(k, v));
    return out;
  }, { replace: true });

  // Debounce the text box so each keystroke does not run a warehouse query.
  useEffect(() => {
    if (text === qf.q) return undefined;
    const id = setTimeout(() => setFilters({ ...qf, q: text }), 400);
    return () => clearTimeout(id);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dropdown options come from the unfiltered list (same cache entry as the Overview's top queries).
  const all = useTopQueries(filters, NO_QUERY_FILTER);
  const active = queriesFiltersToParams(qf);
  const isFiltered = Object.values(active).some((v) => v !== '');
  const result = useTopQueries(filters, active);

  const warehouses = useMemo(() => distinct(all.rows, (r) => [String(r.raw.warehouse_id ?? ''), String(r.raw.warehouse_name ?? '')]), [all.rows]);
  const principals = usePrincipalNames(all.rows.map((r) => String(r.raw.executed_by ?? '')));
  // the filter value stays the id; the option shows the service principal's name (apps, then the workspace) or the email
  const runByLabel = (r: ChildRow) => {
    const id = String(r.raw.executed_by ?? '');
    const name = typeof r.raw.executed_by_name === 'string' ? r.raw.executed_by_name : principals.get(id.toLowerCase());
    return isPrincipalId(id) ? `${name ?? 'Service principal'} · ${idTail(id)}` : id;
  };
  const users = distinct(all.rows, (r) => [String(r.raw.executed_by ?? ''), runByLabel(r)]);
  const splits = useMemo(() => distinct(all.rows, (r) => [String(r.raw.split_key ?? ''), labelForSplitKey(String(r.raw.split_key ?? '')).label]), [all.rows]);

  const select = (id: string, label: string, value: string, options: [string, string][], set: (v: string) => void) => (
    <label className="field" htmlFor={`ce-q-${id}`}>
      {label}
      <select id={`ce-q-${id}`} value={value || ALL} onChange={(e) => set(e.target.value === ALL ? '' : e.target.value)}>
        <option value={ALL}>All</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );

  return (
    <section className="panel">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
        {select('wh', 'Warehouse', qf.warehouse, warehouses, (v) => setFilters({ ...qf, warehouse: v }))}
        {select('by', 'Run by', qf.user, users, (v) => setFilters({ ...qf, user: v }))}
        {select('split', 'Grouped under', qf.split, splits, (v) => setFilters({ ...qf, split: v }))}
        {select('status', 'Status', qf.status, STATUSES, (v) => setFilters({ ...qf, status: v }))}
        <label className="field grow">
          Search query text
          <input type="search" placeholder="e.g. fct_orders" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
      </div>
      <p className="xs muted">Top 200 queries by estimated cost, {filters.from} to {filters.to}</p>
      <QueriesTable rows={result.rows} loading={result.loading} error={result.error ? String(result.error) : null} filtered={isFiltered}
        onOpen={(row) => setLeaf({ row, parent: splitNodeForQueryRow(row) })}
        onClearFilters={() => { setText(''); setFilters(EMPTY_QUERIES_FILTERS); }} />
      <DetailDrawer leaf={leaf} host={cfg.workspaceHost} onClose={() => setLeaf(null)}
        onOpenInExplore={(l) => { setLeaf(null); openInExplore(warehouseNodeForQuery(l.row.raw)); }} />
    </section>
  );
}
