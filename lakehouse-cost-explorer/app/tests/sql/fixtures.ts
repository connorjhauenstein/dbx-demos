export const MD_FIELDS = ['warehouse_id', 'job_id', 'job_run_id', 'dlt_pipeline_id', 'endpoint_name', 'app_id', 'cluster_id'] as const;
type Md = Partial<Record<(typeof MD_FIELDS)[number], string>>;

/** Spark SQL string literal (backslash escaping; '' would concatenate adjacent literals). */
export const lit = (v: string | null | undefined) =>
  v == null ? 'CAST(NULL AS STRING)' : `'${v.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;

export const mapLit = (m?: Record<string, string> | null) =>
  m === null ? 'CAST(NULL AS MAP<STRING, STRING>)'
  : !m || Object.keys(m).length === 0 ? 'CAST(map() AS MAP<STRING, STRING>)'
  : `map(${Object.entries(m).map(([k, v]) => `${lit(k)}, ${lit(v)}`).join(', ')})`;

const ts = (v: string) => `CAST(${lit(v)} AS TIMESTAMP)`;
const union = (name: string, selects: string[], empty: string) =>
  `${name} AS (\n${selects.length ? selects.join('\nUNION ALL\n') : `${empty} WHERE 1 = 0`}\n)`;

export type BilledFx = {
  ws?: string; hr: string; end?: string; product?: string; sku?: string; dbus: number;
  usd: number | null; tags?: Record<string, string>; md?: Md;
};

export function billedCte(rows: BilledFx[]): string {
  const sel = (r: BilledFx) => `SELECT ${lit(r.ws ?? 'ws1')} AS workspace_id, CAST(${ts(r.hr)} AS DATE) AS usage_date, ${ts(r.hr)} AS hr,
  ${r.end ? ts(r.end) : `${ts(r.hr)} + INTERVAL 1 HOUR`} AS usage_end_time, ${lit(r.product ?? 'JOBS')} AS product, ${lit(r.sku ?? 'SKU')} AS sku_name,
  CAST(${r.dbus} AS DOUBLE) AS dbus, CAST(${r.usd ?? 0} AS DOUBLE) AS usd, CAST(${r.usd === null ? r.dbus : 0} AS DOUBLE) AS unpriced_dbus,
  named_struct(${MD_FIELDS.map((f) => `'${f}', ${lit(r.md?.[f])}`).join(', ')}) AS md, ${mapLit(r.tags)} AS tags`;
  return union('billed', rows.map(sel), sel({ hr: '2000-01-01 00:00:00', dbus: 0, usd: 0 }));
}

export type QueryFx = {
  ws?: string; wh: string; id: string; start: string; end: string; taskMs: number; execMs?: number;
  tags?: Record<string, string>; client?: string; user?: string; job?: string; text?: string;
};

export function whQueriesCte(rows: QueryFx[]): string {
  const sel = (q: QueryFx) => `SELECT ${lit(q.ws ?? 'ws1')} AS workspace_id, ${lit(q.wh)} AS warehouse_id, ${lit(q.id)} AS statement_id,
  ${ts(q.start)} AS start_time, ${ts(q.end)} AS end_time, CAST(${q.taskMs} AS BIGINT) AS task_ms, CAST(${q.execMs ?? q.taskMs} AS BIGINT) AS exec_ms,
  ${mapLit(q.tags)} AS qtags, ${lit(q.client ?? 'Databricks Dbt')} AS client_application, ${lit(q.user ?? 'dbt@example.com')} AS executed_by,
  ${lit(q.job)} AS driving_job_id, ${lit(q.text ?? `select /* ${q.id} */ 1`)} AS statement_preview`;
  return union('wh_queries', rows.map(sel), sel({ wh: 'none', id: 'none', start: '2000-01-01 00:00:00', end: '2000-01-01 00:00:00', taskMs: 0 }));
}
