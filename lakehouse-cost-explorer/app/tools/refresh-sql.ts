import { expandSql, type Loader } from './expand-sql';

// Generates the SQL of the materialization job: three small Delta tables that the app reads instead of
// re-scanning account-wide system tables on every click.
//   cost_lines      one row per cost line (the same lines the live queries compute), with per-query attributes
//   cost_reconcile  per-day billed total, computed from billing independently of cost_lines
//   cost_names      job / warehouse / pipeline / cluster / app / notebook names
// The pipeline SQL is the live partials, so the two modes cannot drift apart.

const IDENT = /^(?!.*--)[A-Za-z0-9_-]+$/; // no "--" (SQL comment) even though it would sit inside backticks

/** `catalog.schema` -> "`catalog`.`schema`". Baked into SQL text, so anything unusual is rejected. */
export function quoteSchema(schema: string): string {
  const parts = schema.split('.');
  if (parts.length !== 2 || !parts.every((p) => IDENT.test(p))) {
    throw new Error(`materialized schema must be catalog.schema using letters, digits, _ or - (got "${schema}")`);
  }
  return parts.map((p) => `\`${p}\``).join('.');
}

export const splitStatements = (text: string): string[] =>
  text.split(/;[ \t]*(?:\r?\n|$)/).map((s) => s.trim()).filter(Boolean);

export const LINE_COLUMNS = [
  'workspace_id', 'usage_date', 'hr', 'product', 'resource_type', 'resource_id', 'child_id', 'child_id_tagged',
  'statement_id', 'driving_job_id', 'line_type', 'level_raw', 'level_vals', 'usd', 'dbus', 'unpriced_dbus',
  'statement_label', 'kind', 'executed_by', 'start_time', 'task_ms', 'client_application', 'dbt_model',
  // Added later: last, because INSERT ... SELECT matches columns by position and ALTER TABLE ADD COLUMNS appends.
  'c_usd', 'c_list_usd', 'sku_name', 'cost_source', 'e_usd', 'uc_object',
];

const PIPELINE = 'WITH\n-- @include billed\n,\n-- @include wh_queries\n,\n-- @include q_hour_weight\n,\n-- @include wh_alloc\n,\n-- @include cost_lines\n';
const BILLED_ONLY = 'WITH\n-- @include billed\n';
const NAMES = 'WITH\n-- @include names\n';

/** Job parameters (strings) that the generated SQL expects. */
export const JOB_PARAMETER_NAMES = [
  'workspace_ids', 'discount_pct', 'hierarchy_levels', 'tag_aliases', 'warehouse_split_chain', 'path_json', 'product', 'backfill_days', 'refresh_days',
];

// The app derives these from CE_HIERARCHY_LEVELS / CE_TAG_ALIASES / CE_WAREHOUSE_SPLIT_CHAIN in server/config.ts. The job gets
// the same raw bundle variables and derives them in SQL; tests/sql/job-config.live.test.ts proves the two agree.
/** Per level: [lower(key), ...lower(aliases)], deduplicated, as a JSON string (== config.queryParams.levels_json). */
export const LEVELS_EXPR = `to_json(transform(from_json(:hierarchy_levels, 'array<string>'), k -> array_distinct(concat(array(lower(k)), transform(coalesce(try_element_at(filter(map_entries(from_json(:tag_aliases, 'map<string,array<string>>')), e -> lower(e.key) = lower(k)), 1).value, array()), a -> lower(a))))))`;
/** The configured chain, or per-level tags + dbt model + client + user when empty (== config.queryParams.split_chain_json). */
export const CHAIN_EXPR = `CASE WHEN trim(:warehouse_split_chain) IN ('', '[]') THEN to_json(concat(transform(from_json(:hierarchy_levels, 'array<string>'), k -> concat('tag:', k)), array('tag:@@dbt_model_name', 'client_application', 'executed_by'))) ELSE :warehouse_split_chain END`;

export function buildRefreshStatements(load: Loader, schema: string): string[] {
  const s = quoteSchema(schema);
  const lines = `${s}.cost_lines`;
  const recon = `${s}.cost_reconcile`;
  const names = `${s}.cost_names`;
  const expand = (src: string) => expandSql(src, load).replace(/^-- @param .*\n/gm, '').trim();
  // The date window: backfill when this table is empty, otherwise the last few days (billing restates recent days),
  // widened to reach back to the newest stored day when the job has been paused or failing for longer than that.
  const fromExpr = (table: string | null) => table === null
    ? 'current_date()'
    : `date_sub(current_date(), CASE WHEN (SELECT count(*) FROM ${table}) = 0 THEN CAST(:backfill_days AS INT)
      ELSE least(CAST(:backfill_days AS INT), greatest(CAST(:refresh_days AS INT), datediff(current_date(), (SELECT max(usage_date) FROM ${table})) + 1)) END)`;
  const windowed = (sql: string, from: string) => sql
    .replace(/:date_from\b/g, `(${from})`)
    .replace(/:date_to\b/g, 'current_date()')
    .replace(/:levels_json\b/g, `(${LEVELS_EXPR})`)
    .replace(/:split_chain_json\b/g, `(${CHAIN_EXPR})`)
    // Tables store list prices plus the contract-priced share; the app applies the price basis when it reads them.
    .replace(/:basis\b/g, "'list'");
  const cols = LINE_COLUMNS.join(', ');

  const pipeline = expand(PIPELINE);
  const billed = expand(BILLED_ONLY);
  const reconSelect = 'SELECT workspace_id, usage_date, sum(usd) AS usd, sum(unpriced_dbus) AS unpriced_dbus, max(usage_end_time) AS max_end, sum(c_usd) AS c_usd, sum(c_list_usd) AS c_list_usd, sum(e_usd) AS e_usd FROM billed GROUP BY workspace_id, usage_date';

  return [
    `CREATE TABLE IF NOT EXISTS ${lines} CLUSTER BY (usage_date, workspace_id) AS\n${windowed(pipeline, fromExpr(null))}\nSELECT ${cols} FROM cost_lines WHERE 1 = 0`,
    `INSERT INTO ${lines} REPLACE USING (usage_date)\n${windowed(pipeline, fromExpr(lines))}\nSELECT ${cols} FROM cost_lines WHERE usage_date >= (${fromExpr(lines)})`,
    `CREATE TABLE IF NOT EXISTS ${recon} CLUSTER BY (usage_date, workspace_id) AS\n${windowed(billed, fromExpr(null))}\n${reconSelect} HAVING 1 = 0`,
    `INSERT INTO ${recon} REPLACE USING (usage_date)\n${windowed(billed, fromExpr(recon))}\n${reconSelect}`,
    `CREATE OR REPLACE TABLE ${names} AS\n${expand(NAMES)}\nSELECT workspace_id, resource_type, resource_id, name FROM names`,
  ];
}
