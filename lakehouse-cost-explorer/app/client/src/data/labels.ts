export type ResourceIcon = 'job' | 'warehouse' | 'pipeline' | 'app' | 'endpoint' | 'cluster' | 'notebook' | 'product';

const RESOURCE: Record<string, { label: string; icon: ResourceIcon }> = {
  job: { label: 'Job', icon: 'job' },
  warehouse: { label: 'Warehouse share', icon: 'warehouse' },
  pipeline: { label: 'Pipeline', icon: 'pipeline' },
  app: { label: 'App', icon: 'app' },
  endpoint: { label: 'Serving endpoint', icon: 'endpoint' },
  cluster: { label: 'Cluster', icon: 'cluster' },
  notebook: { label: 'Notebook', icon: 'notebook' },
  lakebase: { label: 'Lakebase project', icon: 'product' },
  genie: { label: 'Genie', icon: 'product' },
  ai_runtime: { label: 'AI Runtime workload', icon: 'product' },
  table: { label: 'Table', icon: 'product' },
  schema: { label: 'Schema', icon: 'product' },
  catalog: { label: 'Catalog', icon: 'product' },
  product: { label: 'Product', icon: 'product' },
};

export function labelForResourceType(type: string): { label: string; icon: ResourceIcon } {
  return RESOURCE[type] ?? { label: type.charAt(0).toUpperCase() + type.slice(1), icon: 'product' };
}

export type SplitKind = 'tag' | 'dbt' | 'client' | 'user' | 'idle' | 'other';

/** Turns the SQL split keys ("client: X", "@@dbt_model_name: m", "Idle", "<tag>: v") into plain labels. */
export function labelForSplitKey(key: string): { label: string; kind: SplitKind } {
  if (key === 'Idle') return { label: 'Idle time', kind: 'idle' };
  const i = key.indexOf(': ');
  if (i < 0) return { label: key, kind: 'other' };
  const head = key.slice(0, i);
  const rest = key.slice(i + 2);
  if (head === 'client') return { label: `Client · ${rest}`, kind: 'client' };
  if (head === 'user') return { label: `User · ${rest}`, kind: 'user' };
  if (head === '@@dbt_model_name') return { label: `dbt model · ${rest}`, kind: 'dbt' };
  return { label: `${head} · ${rest}`, kind: 'tag' };
}

const ACRONYMS = new Set(['AI', 'SQL', 'DLT', 'ML', 'API', 'UC', 'GPU', 'US', 'EU', 'UK', 'AP']);

/** "VECTOR_SEARCH" -> "Vector Search". Text that is not an UPPER_SNAKE enum is returned unchanged. */
export function productLabel(product: string): string {
  if (!/^[A-Z][A-Z0-9_]*$/.test(product)) return product;
  return product.split('_').map((w) => (ACRONYMS.has(w) ? w : w.charAt(0) + w.slice(1).toLowerCase())).join(' ');
}

const KINDS: Record<string, string> = {
  dbt: 'dbt', dashboard: 'Dashboard', genie: 'Genie', sql_editor: 'SQL editor', notebook: 'Notebook', job: 'Job', other: 'Other',
};

/** Plain name for the `kind` column that top_queries derives from the client application. */
export const kindLabel = (kind: string): string => KINDS[kind] ?? 'Other';

/** Where a query's cost comes from (cost_source). */
export const costSourceLabel = (s: unknown) =>
  s === 'attributed' ? 'Databricks attributed (system.billing.attributed_cost)'
    : s === 'mixed' ? 'Partly Databricks attributed, partly estimated by the app'
    : s === 'estimated' ? 'Estimated by the app (billing records the warehouse, not the query)' : undefined;

/** The last 4 characters of an id ("…6141"), shown after a name to tell same-named things apart. */
export const idTail = (id: string) => `…${id.replace(/[^A-Za-z0-9]/g, '').slice(-4)}`;

/** The tail to show after a resolved name; none when the label is still the raw id (no name was found). */
export const tailFor = (label: string, id: unknown) => (typeof id === 'string' && id !== '' && id !== label ? idTail(id) : undefined);

/** Workspace picker label: name first, then the id's last 4 digits to tell same-named workspaces apart. */
export const workspaceLabel = (id: string, name?: string | null) => (name ? `${name} · ${idTail(id)}` : id);

/** The resource types whose ids get a name from the system tables (endpoint ids are already names; products have no id). */
const NAMED: Record<string, string> = {
  job: 'job', warehouse: 'warehouse', pipeline: 'pipeline', cluster: 'cluster', app: 'app', notebook: 'notebook',
  lakebase: 'Lakebase project', ai_runtime: 'AI Runtime workload', table: 'table', schema: 'schema', catalog: 'catalog',
};

/**
 * How a resource reads: its name and id tail. When no system table names it (the label is still its id), "Unnamed pipeline · …6edc"
 * with the id in `hint`. Notebooks show the file name, with the full path in `hint`.
 */
export function resourceName(type: string, label: string, id: unknown): { text: string; tail?: string; hint?: string } {
  // Genie bills by surface (GENIE_CODE, GENIE_ONE, ...) or, for Genie agents, by agent id (no system table names them)
  if (type === 'genie' && label === id && typeof id === 'string') {
    return /^[A-Z_]+$/.test(id) ? { text: productLabel(id) } : { text: 'Genie agent', tail: idTail(id), hint: `Genie agent ${id}` };
  }
  if (NAMED[type] && typeof id === 'string' && id !== '' && label === id) {
    return { text: `Unnamed ${NAMED[type]}`, tail: idTail(id), hint: `${id} · no name in the system tables (it was deleted, or its workspace was)` };
  }
  if (type === 'notebook' && label.includes('/')) return { text: label.slice(label.lastIndexOf('/') + 1), hint: label };
  return { text: label, tail: tailFor(label, id) };
}

// Region names end AWS / Azure / GCP SKUs ("…_US_WEST_OREGON", "…_FROM_US_EAST_N_VIRGINIA"); the tier starts them ("ENTERPRISE_").
const SKU_REGION = /(?:_FROM)?_((?:US|EUROPE|EU|UK|CANADA|AP|ASIA|SA|ME|AF|AUSTRALIA|JAPAN|KOREA|INDIA|BRAZIL|SWITZERLAND|UAE)(?:_[A-Z0-9]+)*)$/;

/** "ENTERPRISE_ALL_PURPOSE_SERVERLESS_COMPUTE_US_WEST_OREGON" -> "All Purpose Serverless Compute", tail "US West Oregon" (tier dropped; show the code on hover). */
export function skuLabel(sku: string): { text: string; tail?: string } {
  if (!/^[A-Z][A-Z0-9_()]*$/.test(sku)) return { text: sku };
  const region = SKU_REGION.exec(sku)?.[1];
  const core = sku.replace(/^(PREMIUM|ENTERPRISE|STANDARD)_/, '').replace(SKU_REGION, '');
  return { text: productLabel(core.replace(/[()]/g, '')), ...(region ? { tail: productLabel(region) } : {}) };
}

/** A job run's row: when it first billed ("Dec 3, 14:00 UTC", hour precision) instead of its run id. */
export function runLabel(runId: string, firstHr: unknown): { text: string; tail?: string; hint?: string } {
  const t = typeof firstHr === 'string' ? new Date(`${firstHr.replace(' ', 'T').slice(0, 19)}Z`) : null;
  if (!/^\d+$/.test(runId) || !t || Number.isNaN(t.getTime())) return { text: runId };
  const day = t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return { text: `${day}, ${t.toISOString().slice(11, 16)} UTC`, tail: idTail(runId), hint: `Run ${runId} · first billed in the hour starting ${day}, ${t.toISOString().slice(11, 16)} UTC` };
}
