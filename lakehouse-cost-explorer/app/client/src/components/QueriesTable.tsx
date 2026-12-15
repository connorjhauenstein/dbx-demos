import { useMemo, useState } from 'react';
import type { ChildRow } from '../data/nodes';
import { nextSort, sortRows, type SortState } from '../data/sort';
import { costSourceLabel, kindLabel, resourceName } from '../data/labels';
import { usd } from '../lib/format';
import { useProgressive } from '../lib/lazy';
import { Callout, Empty, Pill, Skeleton, SortTh, Tip } from './ui/kit';
import { RunBy } from './RunBy';

type QueryColumn = 'label' | 'warehouse' | 'by' | 'when' | 'status' | 'usd';
const FIRST_DIR = { label: 'asc', warehouse: 'asc', by: 'asc', when: 'desc', status: 'asc', usd: 'desc' } as const;
const sortValue = (r: ChildRow, c: QueryColumn) => {
  switch (c) {
    case 'label': return r.label;
    case 'warehouse': return String(r.raw.warehouse_name ?? '');
    case 'by': return String(r.raw.executed_by ?? '');
    case 'when': return String(r.raw.start_time ?? '');
    case 'status': return String((r.raw.status as string | null) ?? 'FINISHED');
    case 'usd': return r.usd;
  }
};

export type QueriesTableProps = {
  rows: ChildRow[]; loading: boolean; error: string | null; filtered: boolean;
  onOpen: (row: ChildRow) => void; onClearFilters: () => void;
};

export function QueriesTable({ rows, loading, error, filtered, onOpen, onClearFilters }: QueriesTableProps) {
  const [sort, setSort] = useState<SortState<QueryColumn>>(null);
  const sorted = useMemo(() => sortRows(rows, sort, sortValue), [rows, sort]);
  // Long lists render in batches as you scroll, so the first rows appear at once.
  const { visible, sentinel, hasMore } = useProgressive(sorted);
  const th = (column: QueryColumn, text: string, right?: boolean) => (
    <SortTh label={text} right={right} dir={sort?.column === column ? sort.dir : 'none'} onSort={() => setSort(nextSort(sort, column, FIRST_DIR[column]))} />
  );
  if (error) return <Callout title="Could not load queries">{error}</Callout>;
  if (loading) return <Skeleton lines={8} />;
  if (rows.length === 0) {
    return (
      <Empty title={filtered ? 'No queries match these filters' : 'No queries in this range'}
        action={filtered ? <button type="button" className="btn" onClick={onClearFilters}>Clear filters</button> : undefined}>
        {filtered ? 'Try a wider date range or clear the filters.' : 'Warehouse queries appear here once billing data lands.'}
      </Empty>
    );
  }
  return (
    <div className="table-wrap">
      <table className="dtable">
        <thead><tr>{th('label', 'Query')}{th('warehouse', 'Warehouse')}{th('by', 'Run by')}{th('when', 'When')}{th('status', 'Status')}{th('usd', 'Cost', true)}</tr></thead>
        <tbody>
          {visible.map((r) => (
            <tr key={r.key}>
              <td className="fill">
                <div className="name">
                  <span className="tag">{kindLabel(String(r.raw.kind))}</span>
                  <Tip onlyIfTruncated text={<span className="mono">{r.label.slice(0, 400)}</span>}><button type="button" className="linkish ellipsis mono" onClick={() => onOpen(r)}>{r.label}</button></Tip>
                </div>
              </td>
              <td style={{ maxWidth: 220 }}><NameCell name={String(r.raw.warehouse_name ?? '')} id={r.raw.warehouse_id} /></td>
              <td style={{ maxWidth: 220 }}><RunBy id={String(r.raw.executed_by ?? '')} appName={typeof r.raw.executed_by_name === 'string' ? r.raw.executed_by_name : null} /></td>
              <td><span className="num">{String(r.raw.start_time ?? '').slice(0, 16).replace('T', ' ')}</span></td>
              <td><QueryStatus status={r.raw.status} error={r.raw.error_message} /></td>
              <td className="r">
                <Tip text={costSourceLabel(r.raw.cost_source) ?? ''}>
                  <span className="num">{usd(r.usd)}</span>{r.raw.cost_source !== 'attributed' && <span className="muted xs"> est.</span>}
                </Tip>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {hasMore && <div ref={sentinel} className="xs muted" style={{ padding: '8px 14px' }}>Showing {visible.length} of {sorted.length}…</div>}
    </div>
  );
}

/** A name with its id tail ("Serverless Starter Warehouse · …c877"), truncated with the full text on hover. */
function NameCell({ name, id }: { name: string; id: unknown }) {
  const { text, tail, hint } = resourceName('warehouse', name, id);
  return (
    <Tip onlyIfTruncated={!hint} text={hint ?? (tail ? `${text} · ${tail}` : text)}>
      <span className="ellipsis">{text}{tail && <span className="muted"> · {tail}</span>}</span>
    </Tip>
  );
}

/** How a query ended. Failures show the start of their error on hover. */
export function QueryStatus({ status, error }: { status: unknown; error: unknown }) {
  if (status === 'FAILED') {
    return <Tip text={typeof error === 'string' && error ? error : 'Failed (no error message recorded)'}><Pill tone="bad" dot={false}>Failed</Pill></Tip>;
  }
  if (status === 'CANCELED') return <Pill dot={false}>Canceled</Pill>;
  return <span className="muted small">Finished</span>;
}
