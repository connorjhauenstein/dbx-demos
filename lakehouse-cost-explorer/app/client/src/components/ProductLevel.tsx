import { productLabel } from '../data/labels';
import { pct, usd } from '../lib/format';
import { Callout, Skeleton } from './ui/kit';

/** Setup check: spend that Explore can only show per product. New Databricks products show up here first. */
export function ProductLevelView({ rows, total, loading, error }: { rows: { key: string; usd: number }[]; total: number; loading: boolean; error: string | null }) {
  const sum = rows.reduce((s, r) => s + r.usd, 0);
  return (
    <section className="panel" style={{ marginTop: 16 }}>
      <h3>Spend without a resource breakdown</h3>
      <p className="small muted">
        Billing records no resource the app maps for these, so Explore shows one line per product and workspace. New
        Databricks products appear here until their id is mapped in <span className="mono">config/queries-src/partials/m_resource_type.sql</span>.
      </p>
      {error ? <Callout title="Could not load this check">{error}</Callout>
        : loading ? <Skeleton lines={3} />
        : rows.length === 0 ? <p className="small muted">Everything in this range breaks down to a resource.</p>
        : (
          <>
            <p className="small">{usd(sum)} of {usd(total)} ({pct(sum, total)}) in this range.</p>
            <div className="table-wrap">
              <table className="dtable">
                <thead><tr><th>Product</th><th className="r">Cost</th><th className="r">Share of spend</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.key}>
                      <td>{productLabel(r.key)}</td>
                      <td className="r"><span className="num">{usd(r.usd)}</span></td>
                      <td className="r"><span className="num">{pct(r.usd, total)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
    </section>
  );
}
