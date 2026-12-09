import { changeText, changeTone, type Change } from '../data/overview';
import { Pill, Skeleton } from './ui/kit';

export type KpiCardProps = {
  label: string;
  value: string | null;
  change?: Change;
  /** Always-visible provenance line, e.g. the period or share. */
  hint?: string;
  /** What the change compares against, e.g. "prior day". */
  priorLabel?: string;
  /** A word (a product name) rather than an amount: set in the UI font instead of monospace. */
  text?: boolean;
  loading?: boolean;
  error?: string | null;
  /** A chip beside the label, e.g. "Estimated". */
  badge?: string;
  /** Makes the tile a button (e.g. to open a breakdown). */
  onClick?: () => void;
};

/** One tile of the KPI strip (place inside `.landscape`). Up is bad, down is good, on fair comparisons only. */
export function KpiCard({ label, value, change, hint, priorLabel = 'prior period', text, loading, error, badge, onClick }: KpiCardProps) {
  const tone = change ? { danger: 'up', positive: 'down', muted: '' }[changeTone(change)] : '';
  return (
    <Tile onClick={onClick}>
      <div className="k">{label}{badge && <> <Pill tone="warn" dot={false}>{badge}</Pill></>}</div>
      {error ? <div className="s up" role="alert">Could not load: {error}</div>
        : loading || value === null ? <div style={{ paddingTop: 8 }}><Skeleton lines={2} /></div>
        : (
          <>
            <div className={`v ${text ? 'text' : ''}`}>{value}</div>
            {change && <div className={`s ${tone}`}>{changeText(change, priorLabel)}</div>}
            {hint && <div className="s">{hint}</div>}
          </>
        )}
    </Tile>
  );
}

function Tile({ onClick, children }: { onClick?: () => void; children: React.ReactNode }) {
  return onClick
    ? <button type="button" className="tile clickable" onClick={onClick}>{children}</button>
    : <div className="tile">{children}</div>;
}
