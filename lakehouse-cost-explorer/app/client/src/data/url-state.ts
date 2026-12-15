import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { useAppConfig } from './config';
import { decodeNode, encodeNode, type NodeRef } from './nodes';
import { selectedDayIn } from './overview';

export { clampRange, isoDay } from '../../../shared/cost/range';
import { clampRange } from '../../../shared/cost/range';

// Costs are always at the account's own prices: contract prices (system.billing.account_prices) where a SKU has one,
// else the promotional list price less discount_pct. `basis` stays in the filters because every query takes it.
/** `ws`: the chosen workspace ids, comma-separated ('' = all configured). */
export type Filters = { from: string; to: string; days: number; basis: 'net'; ws: string; node: NodeRef | null };
export type FilterPatch = Partial<{ from: string; to: string; ws: string; node: NodeRef | null }>;

/** The chosen workspaces as a sorted, de-duplicated comma list; '' = all configured workspaces. */
export function parseWorkspaces(raw: string | null, configured: string[]): string {
  const ok = (id: string) => /^\d+$/.test(id) && (configured.includes('*') || configured.includes(id));
  const ids = [...new Set((raw ?? '').split(',').map((s) => s.trim()).filter(ok))].sort();
  return ids.length === configured.length && !configured.includes('*') ? '' : ids.join(',');
}

export function useFilters(): [Filters, (patch: FilterPatch) => void] {
  const cfg = useAppConfig();
  const [sp, setSp] = useSearchParams();
  const filters = useMemo<Filters>(() => {
    const range = clampRange(sp.get('from'), sp.get('to'), cfg.defaultLookbackDays, cfg.maxLookbackDays);
    // ?ws= is one or more configured workspace ids (comma-separated); sorted so the same choice is the same cache key
    const ws = parseWorkspaces(sp.get('ws'), cfg.workspaceIds);
    return { ...range, basis: 'net', ws, node: decodeNode(sp.get('n')) };
  }, [sp, cfg]);
  const update = useCallback((patch: FilterPatch) => {
    setSp((prev) => {
      const next = new URLSearchParams(prev);
      const { node, ...rest } = patch;
      if (node === null) next.delete('n');
      else if (node) next.set('n', encodeNode(node));
      for (const [k, v] of Object.entries(rest)) {
        if (v === undefined || v === '') next.delete(k);
        else next.set(k, String(v));
      }
      return next;
    });
  }, [setSp]);
  return [filters, update];
}

/** The Overview's clicked day (`?day=`); null when unset or outside the current range. Setting null clears it. */
export function useSelectedDay(f: Pick<Filters, 'from' | 'to'>): [string | null, (day: string | null) => void] {
  const [sp, setSp] = useSearchParams();
  const day = selectedDayIn(sp.get('day'), f.from, f.to);
  const setDay = useCallback((d: string | null) => {
    setSp((prev) => {
      const next = new URLSearchParams(prev);
      if (d) next.set('day', d);
      else next.delete('day');
      return next;
    });
  }, [setSp]);
  return [day, setDay];
}
