import { useEffect, useMemo } from 'react';
import { useAnalyticsQuery } from '@databricks/appkit-ui/react';
import { useAppConfig } from './config';
import { QueryCache } from './queryCache';

const cache = new QueryCache();

/**
 * AppKit's useAnalyticsQuery, plus a browser cache of finished results. AppKit drops a result as soon as no card uses it,
 * so going back to a day or page you already saw would show the loading placeholder again for a server round trip.
 * On a cache hit this returns the stored rows immediately and sends no request.
 */
type Result = { data: unknown; loading: boolean; error: string | null };

export function useCachedQuery(...[key, params, options]: Parameters<typeof useAnalyticsQuery>): Result {
  const ttlMs = useAppConfig().cacheTtlSeconds * 1000;
  const id = useMemo(() => `${key}|${JSON.stringify(params ?? null)}`, [key, params]);
  const cached = cache.get(id, ttlMs);
  const hit = cached !== undefined;
  const { data, loading, error }: Result = useAnalyticsQuery(key, params, { ...options, autoStart: (options?.autoStart ?? true) && !hit });
  useEffect(() => { if (!loading && !error && data != null) cache.set(id, data); }, [id, data, loading, error]);
  return hit ? { data: cached, loading: false, error: null } : { data, loading, error };
}
