import { Seg, Tip } from '../components/ui/kit';
import { useAppConfig } from '../data/config';
import { workspaceLabel } from '../data/labels';
import { useFilters, isoDay } from '../data/url-state';
import { useWorkspaceNames } from '../data/useWorkspaces';

const PRESETS = [7, 30, 90];

/** The page header's global filters: date range, list/net price, workspace. */
export function Filters() {
  const cfg = useAppConfig();
  const [f, setF] = useFilters();
  const names = useWorkspaceNames();
  const presets = PRESETS.filter((d) => d <= cfg.maxLookbackDays);
  const setDays = (d: number) => setF({ from: isoDay(new Date(Date.now() - (d - 1) * 86_400_000)), to: isoDay(new Date()) });
  const label = (id: string) => workspaceLabel(id, names.get(id));
  return (
    <div className="filters">
      <Seg label="Date range" value={String(f.days)} onChange={(v) => setDays(Number(v))}
        options={presets.map((d) => ({ value: String(d), label: `${d}d` }))} />
      <Tip text={`List price is Databricks' list price per SKU. Discounted uses the account's contract price where a SKU has one (system.billing.account_prices); other SKUs get their promotional price${cfg.discountPct > 0 ? ` less a ${cfg.discountPct}% discount` : ' (no flat discount is configured)'}.`}>
        <Seg label="Price basis" value={f.basis} onChange={(v) => setF({ basis: v })}
          options={[{ value: 'list', label: 'List price' }, { value: 'net', label: 'Discounted' }] as const} />
      </Tip>
      {cfg.workspaceIds.length > 1 && (
        <select aria-label="Workspace" value={f.ws || 'all'} onChange={(e) => setF({ ws: e.target.value === 'all' ? '' : e.target.value })}>
          <option value="all">All configured workspaces</option>
          {[...cfg.workspaceIds].sort((a, b) => label(a).localeCompare(label(b))).map((id) => <option key={id} value={id}>{label(id)}</option>)}
        </select>
      )}
    </div>
  );
}
