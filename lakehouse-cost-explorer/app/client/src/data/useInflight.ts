import { useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import type { Filters } from './url-state';

const Row = z.object({
  workspace_id: z.string(), resource_type: z.string(), resource_id: z.string(), key: z.string(), label: z.string(),
  method: z.string(), hours: z.coerce.number(), usd_list: z.coerce.number(), usd_net: z.coerce.number(),
  billed_through: z.string(), computed_at: z.string(),
});
const State = z.object({ rows: z.array(z.unknown()), computedAt: z.number().nullable(), refreshing: z.boolean(), error: z.string().nullable() });

export type InflightRow = z.infer<typeof Row> & { usd: number };

/** "updated 12 min ago" for the estimate's age. */
export function updatedAgo(computedAt: number | null, now = Date.now()): string {
  if (computedAt === null) return 'not computed yet';
  const min = Math.max(0, Math.round((now - computedAt) / 60_000));
  return min < 1 ? 'updated just now' : `updated ${min} min ago`;
}

/** The server's shared estimate (server/inflight.ts). Re-asks every 15 s while a refresh runs, otherwise every minute. */
function useInflightState() {
  const [state, setState] = useState<z.infer<typeof State> | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const waiting = !state || state.refreshing;
  useEffect(() => {
    let alive = true;
    const pull = () => fetch('/api/inflight')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j: unknown) => { if (alive) { setState(State.parse(j)); setFailed(null); } })
      .catch((e: unknown) => { if (alive) setFailed(e instanceof Error ? e.message : String(e)); });
    void pull();
    const id = setInterval(() => void pull(), waiting ? 15_000 : 60_000);
    return () => { alive = false; clearInterval(id); };
  }, [waiting]);
  return { state, failed };
}

/** Estimated cost of work billing has not caught up with yet, for the chosen workspace and price basis. */
export function useInflight(f: Pick<Filters, 'ws' | 'basis'>) {
  const { state, failed } = useInflightState();
  return useMemo(() => {
    const rows: InflightRow[] = (state?.rows ?? []).map((r) => Row.parse(r))
      .filter((r) => !f.ws || r.workspace_id === f.ws)
      .map((r) => ({ ...r, usd: f.basis === 'net' ? r.usd_net : r.usd_list }))
      .sort((a, b) => b.usd - a.usd);
    const since = rows.reduce<string | null>((m, r) => (m === null || r.billed_through < m ? r.billed_through : m), null);
    return {
      rows, total: rows.reduce((s, r) => s + r.usd, 0), since,
      computedAt: state?.computedAt ?? null, refreshing: state?.refreshing ?? true,
      loading: !state || (state.computedAt === null && state.refreshing),
      error: failed ?? (state?.computedAt === null ? state.error : null),
    };
  }, [state, failed, f.ws, f.basis]);
}
