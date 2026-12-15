import { useMemo } from 'react';
import { z } from 'zod';
import { useCachedQuery } from './useCachedQuery';
import { useBaseParams, scopeParams } from './params';
import { normalizeRows } from './useChildren';
import type { Filters } from './url-state';

const Totals = z.object({ failed_usd: z.coerce.number().nullable(), failed_runs: z.coerce.number().nullable(), cancelled_usd: z.coerce.number().nullable() });

/** Job runs that failed, errored, timed out or were cancelled, costliest first (failed_runs.sql), and what failing cost. */
export function useFailedRuns(f: Filters, enabled = true) {
  const base = useBaseParams(f);
  const params = useMemo(() => ({ ...base, ...scopeParams([], '') }), [base]);
  const { data, loading, error } = useCachedQuery('failed_runs', params, { autoStart: enabled });
  const rows = useMemo(() => normalizeRows(data), [data]);
  const totals = useMemo(() => Totals.parse(rows[0]?.raw ?? { failed_usd: 0, failed_runs: 0, cancelled_usd: 0 }), [rows]);
  return { rows, totals, loading: (loading || !enabled) && data == null, error };
}
