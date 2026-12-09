import { useEffect, useState } from 'react';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isPrincipalId = (id: string) => UUID.test(id);

// Names of service principals seen so far this session (null = asked, unknown), shared by every "Run by" cell.
const known = new Map<string, string | null>();

/** Display names for the service-principal ids among `ids` (users are emails and need none), fetched once per id. */
export function usePrincipalNames(ids: string[]): Map<string, string | null> {
  const [, bump] = useState(0);
  const missing = [...new Set(ids.filter((i) => isPrincipalId(i) && !known.has(i.toLowerCase())))];
  const sig = missing.join(',');
  useEffect(() => {
    if (!sig) return;
    for (const id of sig.split(',')) known.set(id.toLowerCase(), null);   // asked: don't ask again while in flight
    void fetch(`/api/principals?ids=${encodeURIComponent(sig)}`)
      .then((r) => (r.ok ? (r.json() as Promise<Record<string, string>>) : ({} as Record<string, string>)))
      .then((names) => { for (const [id, name] of Object.entries(names)) known.set(id.toLowerCase(), name); bump((n) => n + 1); })
      .catch(() => {});
  }, [sig]);
  return known;
}
