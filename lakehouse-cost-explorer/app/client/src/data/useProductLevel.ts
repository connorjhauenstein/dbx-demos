import { useMemo } from 'react';
import { z } from 'zod';
import { useCachedQuery } from './useCachedQuery';
import { useBaseParams, scopeParams } from './params';
import type { Filters } from './url-state';

const Row = z.object({ key: z.string(), usd: z.coerce.number(), total_usd: z.coerce.number() });

/** Spend per product that has no resource breakdown (product_level.sql), and the range's total for scale. */
export function useProductLevel(f: Filters) {
  const base = useBaseParams(f);
  const params = useMemo(() => ({ ...base, ...scopeParams([], '') }), [base]);
  const { data, loading, error } = useCachedQuery('product_level', params);
  const rows = useMemo(() => (Array.isArray(data) ? data.map((r) => Row.parse(r)) : []), [data]);
  return { rows, total: rows[0]?.total_usd ?? 0, loading, error };
}
