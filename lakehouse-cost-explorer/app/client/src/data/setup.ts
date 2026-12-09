export const PROBES = [
  { key: 'probe_billing_usage', table: 'system.billing.usage', schema: 'billing' },
  { key: 'probe_billing_list_prices', table: 'system.billing.list_prices', schema: 'billing' },
  { key: 'probe_billing_account_prices', table: 'system.billing.account_prices', schema: 'billing' },
  { key: 'probe_query_history', table: 'system.query.history', schema: 'query' },
  { key: 'probe_lakeflow_jobs', table: 'system.lakeflow.jobs', schema: 'lakeflow' },
  { key: 'probe_lakeflow_pipelines', table: 'system.lakeflow.pipelines', schema: 'lakeflow' },
  { key: 'probe_compute_warehouses', table: 'system.compute.warehouses', schema: 'compute' },
  { key: 'probe_access_table_lineage', table: 'system.access.table_lineage', schema: 'access' },
  { key: 'probe_storage_table_metrics_history', table: 'system.storage.table_metrics_history', schema: 'storage' },
  { key: 'probe_storage_predictive_optimization', table: 'system.storage.predictive_optimization_operations_history', schema: 'storage' },
  { key: 'probe_data_quality_monitoring', table: 'system.data_quality_monitoring.table_results', schema: 'data_quality_monitoring' },
  { key: 'probe_data_classification', table: 'system.data_classification.results', schema: 'data_classification' },
] as const;

// These schemas only allow USE SCHEMA (already given to all account users); an account admin grants SELECT per table.
const TABLE_GRANT_SCHEMAS = new Set(['data_quality_monitoring', 'data_classification']);

/** The grants that fix the failing probes (terraform/main.tf grants the same set). */
export function grantStatements(sp: string, failing: { schema: string; table: string }[]): string[] {
  if (!failing.length) return [];
  const schemas = [...new Set(failing.filter((p) => !TABLE_GRANT_SCHEMAS.has(p.schema)).map((p) => p.schema))];
  const tables = [...new Set(failing.filter((p) => TABLE_GRANT_SCHEMAS.has(p.schema)).map((p) => p.table))];
  return [
    `GRANT USE CATALOG ON CATALOG system TO \`${sp}\`;`,
    ...schemas.map((s) => `GRANT USE SCHEMA, SELECT ON SCHEMA system.${s} TO \`${sp}\`;`),
    ...tables.map((t) => `GRANT SELECT ON TABLE ${t} TO \`${sp}\`;`),
  ];
}
