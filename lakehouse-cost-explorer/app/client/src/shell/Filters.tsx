import { useEffect, useRef, useState } from 'react';
import { Seg } from '../components/ui/kit';
import { useAppConfig } from '../data/config';
import { workspaceLabel } from '../data/labels';
import { useFilters, isoDay } from '../data/url-state';
import { useWorkspaceNames } from '../data/useWorkspaces';

const PRESETS = [7, 30, 90];

/** The page header's global filters: date range and workspace. Costs are always at the account's own prices. */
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
      {cfg.workspaceIds.length > 1 && (
        <WorkspacePicker ids={[...cfg.workspaceIds].sort((a, b) => label(a).localeCompare(label(b)))} value={f.ws} label={label}
          onChange={(ws) => setF({ ws })} />
      )}
    </div>
  );
}

/** Pick any set of the configured workspaces (none ticked = all of them). */
function WorkspacePicker({ ids, value, label, onChange }: { ids: string[]; value: string; label: (id: string) => string; onChange: (ws: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', esc); };
  }, [open]);
  const chosen = new Set(value ? value.split(',') : []);
  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id); else next.add(id);
    onChange(next.size === 0 || next.size === ids.length ? '' : [...next].sort().join(','));
  };
  const text = chosen.size === 0 ? 'All configured workspaces' : chosen.size === 1 ? label([...chosen][0]) : `${chosen.size} workspaces`;
  return (
    <div className="ms" ref={ref}>
      <button type="button" className="ms-btn" aria-label="Workspaces" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{text}</button>
      {open && (
        <div className="ms-pop" role="group" aria-label="Choose workspaces">
          <label className="ms-opt"><input type="checkbox" checked={chosen.size === 0} onChange={() => onChange('')} />All configured workspaces</label>
          <div className="ms-sep" />
          {ids.map((id) => (
            <label key={id} className="ms-opt"><input type="checkbox" checked={chosen.has(id)} onChange={() => toggle(id)} />{label(id)}</label>
          ))}
        </div>
      )}
    </div>
  );
}
