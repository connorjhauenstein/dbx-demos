import { labelForResourceType, resourceName, workspaceLabel } from '../data/labels';
import { useWorkspaceNames } from '../data/useWorkspaces';
import { updatedAgo, type InflightRow } from '../data/useInflight';
import { usd } from '../lib/format';
import { Drawer, Tip } from './ui/kit';

const hhmm = (ts: string | null) => (ts ? ts.slice(11, 16) : '—');

/** What the "Not yet billed" estimate is made of: each still-running resource, how it was priced, and from when. */
export function InflightDrawer({ open, rows, total, since, computedAt, refreshing, onClose }: {
  open: boolean; rows: InflightRow[]; total: number; since: string | null; computedAt: number | null; refreshing: boolean; onClose: () => void;
}) {
  const workspaces = useWorkspaceNames();
  const shown = rows.filter((r) => r.usd >= 0.005);
  return (
    <Drawer open={open} title="Not yet billed (estimated)" onClose={onClose}>
      <p className="small muted">
        Billing lands hours after the work. This estimates what has run since each product&apos;s last billed hour
        (from <span className="num">{hhmm(since)}</span> UTC) at each resource&apos;s own recent rate, and each line disappears once
        its real cost is billed. Not included in the billed totals. It is shared by everyone using the app and recomputed at
        most every 30 minutes, when someone opens it.
      </p>
      <dl className="facts">
        <dt>Estimated total</dt><dd className="num">{usd(total)}</dd>
        <dt>Computed</dt><dd>{computedAt ? `${new Date(computedAt).toISOString().slice(11, 16)} UTC, ${updatedAgo(computedAt)}` : '—'}{refreshing && ' · refreshing now'}</dd>
      </dl>
      {shown.length === 0 ? <p className="small muted">Nothing is running that billing has not caught up with.</p> : (
        <div className="table-wrap">
          <table className="dtable">
            <thead><tr><th>Resource</th><th>Since</th><th className="r">Hours</th><th className="r">Estimate</th></tr></thead>
            <tbody>
              {shown.map((r) => {
                // product-level usage (e.g. LAKEBASE) has no resource id of its own: say which workspace instead
                const n = resourceName(r.resource_type, r.label, r.resource_id);
                const tail = r.resource_type === 'product' ? workspaceLabel(r.workspace_id, workspaces.get(r.workspace_id)) : n.tail;
                return (
                  <tr key={r.key}>
                    <td className="fill">
                      <div className="name">
                        <span className="tag">{r.resource_type === 'warehouse' ? 'Warehouse' : labelForResourceType(r.resource_type).label}</span>
                        <Tip onlyIfTruncated={!n.hint} text={n.hint ?? (tail ? `${n.text} · ${tail}` : n.text)}>
                          <span className="ellipsis">{n.text}{tail && <span className="muted"> · {tail}</span>}</span>
                        </Tip>
                      </div>
                      <div className="xs muted" style={{ marginTop: 2 }}>{r.method}</div>
                    </td>
                    <td><span className="num">{hhmm(r.billed_through)}</span></td>
                    <td className="r"><span className="num">{r.hours.toFixed(1)}</span></td>
                    <td className="r"><span className="num">{usd(r.usd)}</span><span className="muted xs"> est.</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Drawer>
  );
}
