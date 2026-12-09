import { useMemo } from 'react';
import { z } from 'zod';
import { useCachedQuery } from './useCachedQuery';
import { useAppConfig } from './config';
import { childQueryFor, type ChildQueryKey, type ChildRow, type NodeRef } from './nodes';
import { childQueryParams } from '../../../shared/cost/query-params';
import type { Filters } from './url-state';

const RowSchema = z.object({
  key: z.string().nullable(),
  label: z.string().nullable().optional(),
  usd: z.coerce.number(),
  dbus: z.coerce.number().nullable().optional(),
  n: z.coerce.number().nullable().optional(),
});

export function normalizeRows(data: unknown): ChildRow[] {
  if (!Array.isArray(data)) return [];
  return data.map((item: unknown) => {
    const raw = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
    const r = RowSchema.parse(raw);
    const key = r.key ?? '(null)';
    return { key, label: r.label ?? key, usd: r.usd, dbus: r.dbus ?? 0, n: r.n ?? 0, raw };
  });
}

export function useChildren(node: NodeRef, filters: Filters) {
  const cfg = useAppConfig();
  const cq = childQueryFor(node, cfg.levels.length);
  const sig = JSON.stringify(cq);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const params = useMemo(() => childQueryParams(cfg, filters, cq), [cfg, filters.from, filters.to, filters.ws, filters.basis, sig]);
  const key: ChildQueryKey = cq.queryKey;
  const { data, loading, error } = useCachedQuery(key, params);
  const rows = useMemo(() => normalizeRows(data), [data]);
  return { rows, loading, error };
}
