import { useMemo } from 'react';
import { z } from 'zod';
import { useCachedQuery } from './useCachedQuery';
import { useBaseParams, scopeParams } from './params';
import type { Filters } from './url-state';

const SummarySchema = z.object({
  billed_usd: z.coerce.number(), lines_usd: z.coerce.number(), idle_usd: z.coerce.number(),
  unpriced_dbus: z.coerce.number(), billed_through: z.string().nullable(),
});
export type Summary = z.infer<typeof SummarySchema> & { reconciled: boolean };

export function useSummary(f: Filters) {
  const base = useBaseParams(f);
  const params = useMemo(() => ({ ...base, ...scopeParams([], '') }), [base]);
  const { data, loading, error } = useCachedQuery('summary', params);
  const summary = useMemo<Summary | null>(() => {
    const row: unknown = Array.isArray(data) ? data[0] : undefined;
    if (!row) return null;
    const s = SummarySchema.parse(row);
    return { ...s, reconciled: Math.abs(s.billed_usd - s.lines_usd) < 0.01 };
  }, [data]);
  return { summary, loading, error };
}
