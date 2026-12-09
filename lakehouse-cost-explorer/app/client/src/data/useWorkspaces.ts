import { useMemo } from 'react';
import { z } from 'zod';
import { useCachedQuery } from './useCachedQuery';
import { marker } from '../../../shared/cost/query-params';
import { useAppConfig } from './config';

const Row = z.object({ workspace_id: z.string(), workspace_name: z.string().nullable() });

/** workspace_id -> name for the configured workspaces (empty until loaded; the picker falls back to ids). */
export function useWorkspaceNames(): Map<string, string> {
  const cfg = useAppConfig();
  const params = useMemo(() => ({ workspace_ids: marker.string(cfg.queryParams.workspace_ids) }), [cfg]);
  const { data } = useCachedQuery('workspaces', params);
  return useMemo(() => new Map((Array.isArray(data) ? data.map((r: unknown) => Row.parse(r)) : [])
    .filter((r) => r.workspace_name).map((r) => [r.workspace_id, r.workspace_name!])), [data]);
}
