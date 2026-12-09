import { useAnalyticsQuery } from '@databricks/appkit-ui/react';
import { PROBES } from './setup';

export type ProbeResult = { table: string; schema: string; status: 'ok' | 'failed' | 'checking'; error?: string };

type ProbeKey = (typeof PROBES)[number]['key'];

function useProbe(i: number): ProbeResult {
  const p = PROBES[i];
  const key: ProbeKey = p.key;
  const { data, loading, error } = useAnalyticsQuery(key, null);
  const status: ProbeResult['status'] = loading ? 'checking' : error ? 'failed' : data ? 'ok' : 'checking';
  return { table: p.table, schema: p.schema, status, error: error ?? undefined };
}

/** A fixed set of nine hook calls, so the rules of hooks hold. */
export function useProbes(): ProbeResult[] {
  return [useProbe(0), useProbe(1), useProbe(2), useProbe(3), useProbe(4), useProbe(5), useProbe(6), useProbe(7), useProbe(8)];
}
