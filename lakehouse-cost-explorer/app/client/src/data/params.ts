import { useMemo } from 'react';
import { baseQueryParams, scopeQueryParams } from '../../../shared/cost/query-params';
import { useAppConfig } from './config';
import type { Filters } from './url-state';

// Thin hook wrappers over shared/cost/query-params so the server cache warmer builds identical params.
export function useBaseParams(f: Pick<Filters, 'from' | 'to' | 'ws' | 'basis'>) {
  const cfg = useAppConfig();
  return useMemo(() => baseQueryParams(cfg, f), [f.from, f.to, f.ws, f.basis, cfg]); // eslint-disable-line react-hooks/exhaustive-deps
}

export const scopeParams = scopeQueryParams;
