-- @param storage_usd_per_gb_month DOUBLE
writes AS (
  SELECT DISTINCT
    lower(l.target_table_full_name) AS tbl,
    l.workspace_id,
    l.statement_id,
    l.entity_metadata.job_info.job_id AS job_id,
    l.entity_metadata.dlt_pipeline_info.dlt_pipeline_id AS pipeline_id
  FROM system.access.table_lineage l
  WHERE l.target_table_full_name IS NOT NULL
    AND l.event_date BETWEEN CAST(:date_from AS DATE) AND CAST(:date_to AS DATE)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), l.workspace_id))
),
writer_usd AS (
  -- keyed by workspace: job and pipeline ids are only unique within a workspace
  SELECT 'query' AS writer_type, workspace_id, statement_id AS writer_id, sum(usd) AS usd
  FROM cost_lines WHERE line_type = 'wh_query' AND statement_id IS NOT NULL GROUP BY 1, 2, 3
  UNION ALL
  SELECT 'job', workspace_id, resource_id, sum(usd) FROM cost_lines WHERE resource_type = 'job' GROUP BY 1, 2, 3
  UNION ALL
  SELECT 'pipeline', workspace_id, resource_id, sum(usd) FROM cost_lines WHERE resource_type = 'pipeline' GROUP BY 1, 2, 3
),
-- Table maintenance run by hand on a warehouse (OPTIMIZE, VACUUM, ANALYZE, REORG) leaves no lineage: read the table from
-- the statement text. Only fully qualified names (catalog.schema.table), since history does not record the session's catalog.
maint AS (
  SELECT DISTINCT workspace_id, statement_id,
         lower(replace(regexp_extract(statement_label, '(?i)^\\s*(?:OPTIMIZE|VACUUM|ANALYZE\\s+TABLE|REORG\\s+TABLE)\\s+([`\\w]+\\.[`\\w]+\\.[`\\w]+)', 1), '`', '')) AS tbl
  FROM cost_lines
  WHERE line_type = 'wh_query' AND statement_id IS NOT NULL
    AND statement_label RLIKE '(?i)^\\s*(OPTIMIZE|VACUUM|ANALYZE\\s+TABLE|REORG\\s+TABLE)\\s'
),
writer_tables AS (
  SELECT DISTINCT 'query' AS writer_type, workspace_id, statement_id AS writer_id, tbl FROM writes WHERE statement_id IS NOT NULL
  UNION
  SELECT 'query', workspace_id, statement_id, tbl FROM maint WHERE tbl <> ''
  UNION
  SELECT 'job', workspace_id, job_id, tbl FROM writes WHERE job_id IS NOT NULL
  UNION
  SELECT 'pipeline', workspace_id, pipeline_id, tbl FROM writes WHERE pipeline_id IS NOT NULL
),
write_share AS (
  SELECT wt.tbl, wt.writer_type, wt.workspace_id, wt.writer_id,
         u.usd / count(*) OVER (PARTITION BY wt.writer_type, wt.workspace_id, wt.writer_id) AS usd
  FROM writer_tables wt
  JOIN writer_usd u ON u.writer_type = wt.writer_type AND u.workspace_id = wt.workspace_id AND u.writer_id = wt.writer_id
),
w_agg AS (
  SELECT tbl,
         sum(CASE WHEN writer_type = 'query' THEN usd ELSE 0 END) AS query_write_usd,
         sum(CASE WHEN writer_type = 'job' THEN usd ELSE 0 END) AS job_write_usd,
         sum(CASE WHEN writer_type = 'pipeline' THEN usd ELSE 0 END) AS pipeline_write_usd,
         count(DISTINCT concat(writer_type, ':', workspace_id, ':', writer_id)) AS n_writers
  FROM write_share
  GROUP BY tbl
),
po_tbl AS (
  SELECT to_date(start_time) AS d, lower(concat_ws('.', catalog_name, schema_name, table_name)) AS tbl,
         sum(CAST(usage_quantity AS DOUBLE)) AS q
  FROM system.storage.predictive_optimization_operations_history
  WHERE to_date(start_time) BETWEEN CAST(:date_from AS DATE) AND CAST(:date_to AS DATE)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
  GROUP BY 1, 2
),
po_share AS (
  SELECT t.tbl, sum(pd.usd * t.q / nullif(tot.q, 0)) AS usd
  FROM po_tbl t
  JOIN (SELECT d, sum(q) AS q FROM po_tbl GROUP BY d) tot ON tot.d = t.d
  JOIN (SELECT usage_date AS d, sum(usd) AS usd FROM cost_lines WHERE product = 'PREDICTIVE_OPTIMIZATION' GROUP BY 1) pd ON pd.d = t.d
  GROUP BY t.tbl
),
storage AS (
  SELECT lower(concat_ws('.', catalog_name, schema_name, table_name)) AS tbl, max_by(active_bytes, snapshot_date) AS bytes
  FROM system.storage.table_metrics_history
  WHERE snapshot_date BETWEEN CAST(:date_from AS DATE) AND CAST(:date_to AS DATE)
  GROUP BY 1
),
-- Data quality monitoring and data classification bill per table, schema or catalog (cost_lines.uc_object). A schema's
-- charge goes evenly to the tables monitored in it, a catalog's evenly to its tables.
mon_usd AS (
  SELECT usage_date AS d, product, split_part(uc_object, ':', 1) AS kind, split_part(uc_object, ':', 2) AS id, sum(usd) AS usd
  FROM cost_lines
  WHERE product IN ('DATA_QUALITY_MONITORING', 'DATA_CLASSIFICATION') AND uc_object IS NOT NULL
  GROUP BY 1, 2, 3, 4
),
table_ids AS (
  SELECT table_id, max_by(lower(concat_ws('.', catalog_name, schema_name, table_name)), snapshot_date) AS tbl
  FROM system.storage.table_metrics_history
  WHERE snapshot_date BETWEEN date_sub(CAST(:date_from AS DATE), 7) AND CAST(:date_to AS DATE)
    AND table_id IN (SELECT id FROM mon_usd WHERE kind = 'table')
  GROUP BY 1
),
schema_tables AS (
  SELECT DISTINCT schema_id, lower(concat_ws('.', catalog_name, schema_name, table_name)) AS tbl
  FROM system.data_quality_monitoring.table_results
  WHERE to_date(event_time) BETWEEN CAST(:date_from AS DATE) AND CAST(:date_to AS DATE)
    AND schema_id IN (SELECT id FROM mon_usd WHERE kind = 'schema')
),
catalog_names AS (
  SELECT DISTINCT catalog_id, lower(catalog_name) AS catalog_name
  FROM system.data_classification.results
  WHERE catalog_id IN (SELECT id FROM mon_usd WHERE kind = 'catalog')
),
mon_share AS (
  SELECT tbl, sum(usd) AS usd FROM (
    SELECT t.tbl, m.usd FROM mon_usd m JOIN table_ids t ON m.kind = 'table' AND t.table_id = m.id
    UNION ALL
    SELECT s.tbl, m.usd / count(*) OVER (PARTITION BY m.d, m.product, m.id)
    FROM mon_usd m JOIN schema_tables s ON m.kind = 'schema' AND s.schema_id = m.id
    UNION ALL
    SELECT st.tbl, m.usd / count(*) OVER (PARTITION BY m.d, m.product, m.id)
    FROM mon_usd m JOIN catalog_names c ON m.kind = 'catalog' AND c.catalog_id = m.id
    JOIN storage st ON split_part(st.tbl, '.', 1) = c.catalog_name AND st.bytes > 0
  )
  GROUP BY tbl
),
table_cost AS (
  SELECT a.tbl,
         coalesce(w.query_write_usd, 0) AS query_write_usd,
         coalesce(w.job_write_usd, 0) AS job_write_usd,
         coalesce(w.pipeline_write_usd, 0) AS pipeline_write_usd,
         coalesce(p.usd, 0) AS po_usd,
         coalesce(mo.usd, 0) AS monitoring_usd,
         coalesce(s.bytes, 0) / 1e9 AS gb,
         coalesce(s.bytes, 0) / 1e9 * CAST(:storage_usd_per_gb_month AS DOUBLE)
           * (datediff(DAY, CAST(:date_from AS DATE), CAST(:date_to AS DATE)) + 1) / 30 AS storage_usd,
         coalesce(w.n_writers, 0) AS n_writers
  -- Storage-only tables count too (large cold tables are often the costliest). table_metrics_history is
  -- metastore-wide with no workspace_id, so storage-only tables are limited to catalogs the configured
  -- workspaces write to or optimize in this range.
  FROM (
    SELECT tbl FROM w_agg
    UNION SELECT tbl FROM po_share
    UNION SELECT tbl FROM mon_share
    UNION SELECT s.tbl FROM storage s
      WHERE s.bytes > 0
        AND split_part(s.tbl, '.', 1) IN (
          SELECT split_part(tbl, '.', 1) FROM writes UNION SELECT split_part(tbl, '.', 1) FROM po_tbl)
  ) a
  LEFT JOIN w_agg w ON w.tbl = a.tbl
  LEFT JOIN po_share p ON p.tbl = a.tbl
  LEFT JOIN mon_share mo ON mo.tbl = a.tbl
  LEFT JOIN storage s ON s.tbl = a.tbl
)
