import { usd } from '../lib/format';
import { Card } from './Card';
import { Callout, Empty, Skeleton, Tip } from './ui/kit';

/** `tail` ("…ec70") follows a resolved name so same-named rows stay distinct. */
export type TopRow = { key: string; label: string; tail?: string; hint?: string; usd: number; share: number };

/** Height of one label-plus-bar row including the gap below it. */
const ROW_HEIGHT = 41;

/** A ranked list with bars. Rows are buttons when `onRowClick` is given. */
export function TopListCard({ title, subtitle, rows, onRowClick, loading, error, emptyText = 'No cost in this range.', slots = 5, selectedKey = null }: {
  title: string; subtitle?: string; rows: TopRow[]; onRowClick?: (row: TopRow) => void;
  /** A highlighted row (the others are dimmed), e.g. the product the daily chart is focused on. */
  selectedKey?: string | null;
  loading?: boolean; error?: string | null; emptyText?: string;
  /** Rows the card always has room for (extra rows are not shown), so its height never depends on the data. */
  slots?: number;
}) {
  const max = Math.max(...rows.map((r) => r.usd), 0);
  const shown = rows.slice(0, slots);
  return (
    <Card title={title} subtitle={subtitle}>
      <div style={{ height: slots * ROW_HEIGHT, display: 'flex', flexDirection: 'column', justifyContent: shown.length || loading || error ? 'flex-start' : 'center' }}>
        {error ? <Callout title={`Could not load ${title.toLowerCase()}`}>{error}</Callout>
          : loading ? <Skeleton lines={Math.min(slots, 5)} />
          : shown.length === 0 ? <Empty title={emptyText} />
          : (
            <ul className="bars">
              {shown.map((r) => {
                const body = (
                  <>
                    <span className="row"><Tip onlyIfTruncated={!r.hint} text={r.hint ?? (r.tail ? `${r.label} · ${r.tail}` : r.label)}><span className="ellipsis">{r.label}{r.tail && <span className="muted"> · {r.tail}</span>}</span></Tip><span className="num">{usd(r.usd)}</span></span>
                    <span className="track" aria-hidden><i style={{ width: `${max > 0 ? (r.usd / max) * 100 : 0}%` }} /></span>
                  </>
                );
                return (
                  <li key={r.key} className={selectedKey ? (r.key === selectedKey ? 'on' : 'dim') : undefined}>
                    {onRowClick && r.key !== '__other__' ? <button type="button" onClick={() => onRowClick(r)} aria-label={`${r.label}, ${usd(r.usd)}`} aria-pressed={selectedKey ? r.key === selectedKey : undefined}>{body}</button> : <div>{body}</div>}
                  </li>
                );
              })}
            </ul>
          )}
      </div>
    </Card>
  );
}
