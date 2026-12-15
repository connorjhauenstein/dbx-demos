import { Callout, Pill, Tip } from './ui/kit';
import { useSummary, type Summary } from '../data/useSummary';
import type { Filters } from '../data/url-state';
import { dbus } from '../lib/format';

const LINE_HEIGHT = 24;

export type SummaryBarViewProps = { summary: Summary | null; loading: boolean; error: string | null };

/** Quiet provenance line: reconciles to billing, how fresh the data is, and any unpriced usage. Same height loading or loaded. */
export function SummaryBarView({ summary, loading, error }: SummaryBarViewProps) {
  if (error) return <Callout title="Could not load cost summary">{error}</Callout>;
  return (
    <div role="status" className="small muted" style={{ minHeight: LINE_HEIGHT, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14 }}>
      {loading || !summary ? 'Checking against billing…' : (
        <>
          {summary.reconciled
            ? <Tip text="Every dollar of the bill is in the lines, and every DBU in system.billing.usage is in exactly one line."><Pill tone="ok">Matches billing</Pill></Tip>
            : <Tip text={`${summary.mismatch ?? ''} If a refresh just ran, reload in a minute; otherwise see AGENTS.md, section: When the Overview says Differs from billing.`}><Pill tone="bad">Differs from billing</Pill></Tip>}
          <span>Billing data through <span className="num">{summary.billed_through ?? '—'}</span> UTC</span>
          {summary.unpriced_dbus > 0 && <span><span className="num">{dbus(summary.unpriced_dbus)}</span> DBU have no price in system.billing.list_prices and are not in the totals</span>}
        </>
      )}
    </div>
  );
}

export function SummaryBar({ filters }: { filters: Filters }) {
  return <SummaryBarView {...useSummary(filters)} />;
}
