import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { useAppConfig } from './config';
import { decodeNode, encodeNode, type NodeRef } from './nodes';
import { selectedDayIn } from './overview';

export { clampRange, isoDay } from '../../../shared/cost/range';
import { clampRange } from '../../../shared/cost/range';

export type Basis = 'list' | 'net';
export type Filters = { from: string; to: string; days: number; basis: Basis; ws: string; node: NodeRef | null };
export type FilterPatch = Partial<{ from: string; to: string; basis: Basis; ws: string; node: NodeRef | null }>;

export function useFilters(): [Filters, (patch: FilterPatch) => void] {
  const cfg = useAppConfig();
  const [sp, setSp] = useSearchParams();
  const filters = useMemo<Filters>(() => {
    const range = clampRange(sp.get('from'), sp.get('to'), cfg.defaultLookbackDays, cfg.maxLookbackDays);
    const basis: Basis = sp.get('basis') === 'net' || (sp.get('basis') === null && cfg.priceBasis === 'net') ? 'net' : 'list';
    const wsParam = sp.get('ws') ?? '';
    const ws = /^\d+$/.test(wsParam) && (cfg.workspaceIds.includes('*') || cfg.workspaceIds.includes(wsParam)) ? wsParam : '';
    return { ...range, basis, ws, node: decodeNode(sp.get('n')) };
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
