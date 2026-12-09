import { WorkspaceClient } from '@databricks/sdk-experimental';

// Names for service principals that run queries ("Run by" shows their application id). The workspace SCIM API knows the
// principals assigned to this workspace; the list is fetched at most every 10 minutes and kept in memory.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REFRESH_MS = 10 * 60_000;

let client: WorkspaceClient | null = null;
let names = new Map<string, string>();
let loadedAt = 0;
let loading: Promise<void> | null = null;

async function load() {
  client ??= new WorkspaceClient({});
  const next = new Map<string, string>();
  for await (const sp of client.servicePrincipalsV2.list({ attributes: 'applicationId,displayName' })) {
    if (sp.applicationId && sp.displayName) next.set(sp.applicationId.toLowerCase(), sp.displayName);
  }
  names = next;
  loadedAt = Date.now();
}

/** Application id -> display name for the given ids (unknown ids are left out). Never throws: no access means no names. */
export async function principalNames(ids: string[]): Promise<Record<string, string>> {
  const wanted = [...new Set(ids.map((i) => i.trim().toLowerCase()).filter((i) => UUID.test(i)))].slice(0, 500);
  if (!wanted.length) return {};
  if (Date.now() - loadedAt > REFRESH_MS) {
    loading ??= load().catch((err: unknown) => { console.warn('[cost-explorer] could not list service principals:', err instanceof Error ? err.message : err); loadedAt = Date.now(); }).finally(() => { loading = null; });
    await loading;
  }
  return Object.fromEntries(wanted.flatMap((id) => (names.has(id) ? [[id, names.get(id)!]] : [])));
}
