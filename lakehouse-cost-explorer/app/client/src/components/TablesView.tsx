import { useMemo, useState } from 'react';
import { Fragment } from 'react';
import type { ChildRow } from '../data/nodes';
import { MORE_KEY } from '../data/nodes';
import { nextSort, sortRows, type SortState } from '../data/sort';
import { dbus, usd } from '../lib/format';
import { useProgressive } from '../lib/lazy';
import { Callout, Drawer, Skeleton, SortTh } from './ui/kit';

// eslint-disable-next-line react-refresh/only-export-components
export const TABLE_COLUMNS = [
  { key: 'label', header: 'Table' }, { key: 'usd', header: 'Total $' }, { key: 'query_write_usd', header: 'Query writes $' },
  { key: 'job_write_usd', header: 'Job writes $' }, { key: 'pipeline_write_usd', header: 'Pipeline writes $' },
  { key: 'po_usd', header: 'Optimization $' }, { key: 'monitoring_usd', header: 'Monitoring $' }, { key: 'storage_usd', header: 'Storage $ (est.)' }, { key: 'gb', header: 'GB' }, { key: 'n_writers', header: 'Writers' },
];

const writes = (r: ChildRow) => Number(r.raw.query_write_usd ?? 0) + Number(r.raw.job_write_usd ?? 0) + Number(r.raw.pipeline_write_usd ?? 0);

type TableColumn = 'label' | 'usd' | 'writes' | 'po' | 'monitoring' | 'storage' | 'writers';
const sortValue = (r: ChildRow, c: TableColumn) => {
  switch (c) {
    case 'label': return r.label;
    case 'usd': return r.usd;
    case 'writes': return writes(r);
    case 'po': return Number(r.raw.po_usd ?? 0);
    case 'monitoring': return Number(r.raw.monitoring_usd ?? 0);
    case 'storage': return Number(r.raw.storage_usd ?? 0);
    case 'writers': return r.raw.n_writers == null ? null : Number(r.raw.n_writers);
  }
};

export function TablesView({ rows, loading, error, onOpen }: { rows: ChildRow[]; loading: boolean; error: string | null; onOpen: (table: string) => void }) {
  const [sort, setSort] = useState<SortState<TableColumn>>(null);
  const sorted = useMemo(() => sortRows(rows, sort, sortValue), [rows, sort]);
  // Long lists render in batches as you scroll, so the first rows appear at once.
  const { visible, sentinel, hasMore } = useProgressive(sorted);
  const th = (column: TableColumn, text: string, right?: boolean) => (
    <SortTh label={text} right={right} dir={sort?.column === column ? sort.dir : 'none'}
      onSort={() => setSort(nextSort(sort, column, column === 'label' ? 'asc' : 'desc'))} />
  );
  if (error) return <Callout title="Could not load table costs">{error}</Callout>;
  if (loading) return <Skeleton lines={8} />;
  if (!rows.length) return <p className="small muted">No table writes or optimization in this range.</p>;
  return (
    <div className="table-wrap">
      <table className="dtable">
        <thead><tr>{th('label', 'Table')}{th('usd', 'Total', true)}{th('writes', 'Writes', true)}{th('po', 'Optimization', true)}{th('monitoring', 'Monitoring', true)}{th('storage', 'Storage (est.)', true)}{th('writers', 'Writers', true)}</tr></thead>
        <tbody>
          {visible.map((r) => (
            <tr key={r.key}>
              <td>{r.key === MORE_KEY ? <span className="muted">{r.label}</span>
                : <button type="button" className="linkish mono" onClick={() => onOpen(r.key)}>{r.label}</button>}</td>
              <td className="r"><span className="num">{usd(r.usd)}</span></td>
              <td className="r"><span className="num">{usd(writes(r))}</span></td>
              <td className="r"><span className="num">{usd(Number(r.raw.po_usd ?? 0))}</span></td>
              <td className="r"><span className="num">{usd(Number(r.raw.monitoring_usd ?? 0))}</span></td>
              <td className="r"><span className="num">{usd(Number(r.raw.storage_usd ?? 0))}</span></td>
              <td className="r"><span className="num">{r.raw.n_writers == null ? '' : Number(r.raw.n_writers)}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
      {hasMore && <div ref={sentinel} className="xs muted" style={{ padding: '8px 14px' }}>Showing {visible.length} of {sorted.length}…</div>}
    </div>
  );
}

export function WritersDrawerView({ table, breakdown, rows, loading, error, onClose }: { table: string | null; breakdown?: ChildRow; rows: ChildRow[]; loading: boolean; error: string | null; onClose: () => void }) {
  const parts: [string, unknown][] = breakdown ? [['Total', breakdown.usd], ['Query writes', breakdown.raw.query_write_usd], ['Job writes', breakdown.raw.job_write_usd],
    ['Pipeline writes', breakdown.raw.pipeline_write_usd], ['Optimization', breakdown.raw.po_usd], ['Monitoring', breakdown.raw.monitoring_usd], ['Storage (estimated)', breakdown.raw.storage_usd]] : [];
  return (
    <Drawer open={table !== null} title={<span className="mono">{table ?? ''}</span>} onClose={onClose}>
      {breakdown && (
        <dl className="facts">
          {parts.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd className="num">{usd(Number(v ?? 0))}</dd></Fragment>)}
          <dt>Size</dt><dd className="num">{dbus(Number(breakdown.raw.gb ?? 0))} GB</dd>
        </dl>
      )}
      {error ? <Callout title="Could not load writers">{error}</Callout>
        : loading ? <Skeleton lines={4} />
        : (
          <div className="table-wrap">
            <table className="dtable">
              <thead><tr><th>Writer</th><th>Name</th><th className="r">Write cost</th></tr></thead>
              <tbody>
                {rows.map((w) => (
                  <tr key={`${String(w.raw.writer_type)}:${w.key}`}>
                    <td><span className="tag">{String(w.raw.writer_type)}</span></td>
                    <td className="ellipsis" style={{ maxWidth: 280 }}>{w.label}</td>
                    <td className="r"><span className="num">{usd(w.usd)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </Drawer>
  );
}
