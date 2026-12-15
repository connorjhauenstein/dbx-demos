import { useMemo, useState, type ReactNode } from 'react';
import { Fragment } from 'react';
import type { ChildRow } from '../data/nodes';
import { MORE_KEY } from '../data/nodes';
import { nextSort, sortRows, type SortState } from '../data/sort';
import { dbus, usd } from '../lib/format';
import { useProgressive } from '../lib/lazy';
import { Callout, Drawer, Skeleton, SortTh, Tip } from './ui/kit';
import type { UpstreamRow } from '../data/useTables';
import { isPrincipalId } from '../data/usePrincipals';
import { RunBy } from './RunBy';

// eslint-disable-next-line react-refresh/only-export-components
export const TABLE_COLUMNS = [
  { key: 'label', header: 'Table' }, { key: 'owner', header: 'Owner' }, { key: 'usd', header: 'Total $' }, { key: 'query_write_usd', header: 'Query writes $' },
  { key: 'job_write_usd', header: 'Job writes $' }, { key: 'pipeline_write_usd', header: 'Pipeline writes $' },
  { key: 'po_usd', header: 'Optimization $' }, { key: 'monitoring_usd', header: 'Monitoring $' }, { key: 'storage_usd', header: 'Storage $' }, { key: 'gb', header: 'GB' }, { key: 'n_writers', header: 'Writers' },
];

/** A table's cost owner: a tag value, a user, or a service principal (shown by name, like Run by). */
function Owner({ owner, source }: { owner: string; source: string }) {
  if (isPrincipalId(owner)) return <RunBy id={owner} />;
  return <Tip text={`From the ${source}`}><span className="ellipsis">{owner}</span></Tip>;
}

/** Storage dollars come only from the cloud bill (partials/storage_cost.sql); until that is wired in there are none to show. */
// eslint-disable-next-line react-refresh/only-export-components
export const hasStorageCost = (rows: ChildRow[]) => rows.some((r) => Number(r.raw.storage_usd ?? 0) > 0);

const writes = (r: ChildRow) => Number(r.raw.query_write_usd ?? 0) + Number(r.raw.job_write_usd ?? 0) + Number(r.raw.pipeline_write_usd ?? 0);

type TableColumn = 'label' | 'owner' | 'usd' | 'writes' | 'po' | 'monitoring' | 'storage' | 'writers';
const sortValue = (r: ChildRow, c: TableColumn) => {
  switch (c) {
    case 'label': return r.label;
    case 'owner': return r.raw.owner == null ? null : String(r.raw.owner as string);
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
  const storage = hasStorageCost(rows);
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
        <thead><tr>{th('label', 'Table')}{th('owner', 'Owner')}{th('usd', 'Total', true)}{th('writes', 'Writes', true)}{th('po', 'Optimization', true)}{th('monitoring', 'Monitoring', true)}{storage && th('storage', 'Storage', true)}{th('writers', 'Writers', true)}</tr></thead>
        <tbody>
          {visible.map((r) => (
            <tr key={r.key}>
              <td>{r.key === MORE_KEY ? <span className="muted">{r.label}</span>
                : <button type="button" className="linkish mono" onClick={() => onOpen(r.key)}>{r.label}</button>}</td>
              <td className="small" style={{ maxWidth: 200 }}>{r.raw.owner != null && <Owner owner={String(r.raw.owner as string)} source={String(r.raw.owner_source as string)} />}</td>
              <td className="r"><span className="num">{usd(r.usd)}</span></td>
              <td className="r"><span className="num">{usd(writes(r))}</span></td>
              <td className="r"><span className="num">{usd(Number(r.raw.po_usd ?? 0))}</span></td>
              <td className="r"><span className="num">{usd(Number(r.raw.monitoring_usd ?? 0))}</span></td>
              {storage && <td className="r"><span className="num">{usd(Number(r.raw.storage_usd ?? 0))}</span></td>}
              <td className="r"><span className="num">{r.raw.n_writers == null ? '' : Number(r.raw.n_writers)}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
      {hasMore && <div ref={sentinel} className="xs muted" style={{ padding: '8px 14px' }}>Showing {visible.length} of {sorted.length}…</div>}
    </div>
  );
}

export function WritersDrawerView({ table, breakdown, rows, loading, error, onClose, children }: { table: string | null; breakdown?: ChildRow; rows: ChildRow[]; loading: boolean; error: string | null; onClose: () => void; children?: ReactNode }) {
  const parts: [string, unknown][] = breakdown ? [['Total', breakdown.usd], ['Query writes', breakdown.raw.query_write_usd], ['Job writes', breakdown.raw.job_write_usd],
    ['Pipeline writes', breakdown.raw.pipeline_write_usd], ['Optimization', breakdown.raw.po_usd], ['Monitoring', breakdown.raw.monitoring_usd],
    ...(Number(breakdown.raw.storage_usd ?? 0) > 0 ? [['Storage', breakdown.raw.storage_usd] as [string, unknown]] : [])] : [];
  return (
    <Drawer open={table !== null} title={<span className="mono">{table ?? ''}</span>} onClose={onClose}>
      {breakdown && (
        <dl className="facts">
          {parts.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd className="num">{usd(Number(v ?? 0))}</dd></Fragment>)}
          <dt>Size</dt><dd className="num">{dbus(Number(breakdown.raw.gb ?? 0))} GB</dd>
          {breakdown.raw.owner != null && <><dt>Owner</dt><dd><Owner owner={String(breakdown.raw.owner as string)} source={String(breakdown.raw.owner_source as string)} /></dd></>}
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
      {children}
    </Drawer>
  );
}

const LEVEL = ['', 'Feeds it directly', '2 levels up', '3 levels up', '4 levels up', '5 levels up'];

/** The tables upstream of this one in lineage, by level, each with its own cost and writers. No cost is rolled up or shared. */
export function UpstreamView({ rows, loading, error, onOpen }: { rows: UpstreamRow[]; loading: boolean; error: string | null; onOpen: (table: string) => void }) {
  const short = (t: string) => t.split('.').slice(-2).join('.');
  return (
    <section style={{ marginTop: 20 }}>
      <h3>What powers it</h3>
      <p className="small muted" style={{ margin: '4px 0 10px' }}>
        Tables upstream in lineage, with each one’s own cost (writes, optimization, monitoring). Shown for
        context: none of it is added to this table’s cost.
      </p>
      {error ? <Callout title="Could not load lineage">{error}</Callout>
        : loading ? <Skeleton lines={4} />
        : rows.length === 0 ? <p className="small muted">No upstream tables in lineage for this range.</p>
        : (
          <div className="table-wrap">
            <table className="dtable" style={{ tableLayout: 'fixed', width: '100%' }}>
              <colgroup><col style={{ width: '48%' }} /><col style={{ width: '34%' }} /><col style={{ width: '18%' }} /></colgroup>
              <thead><tr><th>Upstream table</th><th>Written by</th><th className="r">Own cost</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <Fragment key={r.key}>
                    {(i === 0 || rows[i - 1].depth !== r.depth) && (
                      <tr><td colSpan={3} className="xs muted" style={{ paddingTop: 10 }}>{LEVEL[r.depth] ?? `${r.depth} levels up`}</td></tr>
                    )}
                    <tr>
                      <td>
                        <Tip onlyIfTruncated text={r.key}>
                          <button type="button" className="linkish mono ellipsis" onClick={() => onOpen(r.key)}>{short(r.key)}</button>
                        </Tip>
                        {r.depth > 1 && <div className="xs muted ellipsis">→ {short(r.feeds)}</div>}
                      </td>
                      <td>
                        {r.writers.length === 0 ? <span className="xs muted">no writes in range</span>
                          : r.writers.slice(0, 2).map((w) => (
                            <div key={`${w.type}:${w.label}`} className="xs ellipsis"><span className="tag">{w.type}</span> {w.label}</div>
                          ))}
                      </td>
                      <td className="r"><span className="num">{usd(r.usd)}</span></td>
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </section>
  );
}
