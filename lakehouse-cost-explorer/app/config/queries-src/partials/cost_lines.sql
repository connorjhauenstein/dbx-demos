-- Lines at list price plus their contract-priced share (see billed); cost_lines below puts usd on the chosen price basis.
cost_lines_list AS (
  SELECT x.*, transform(x.level_raw, v -> coalesce(v, '(untagged)')) AS level_vals
  FROM (
    SELECT
      b.workspace_id, b.usage_date, b.hr, b.product,
      CASE WHEN b.md.job_id IS NOT NULL THEN 'job'
           WHEN b.md.dlt_pipeline_id IS NOT NULL THEN 'pipeline'
           WHEN b.md.endpoint_name IS NOT NULL THEN 'endpoint'
           WHEN b.md.app_id IS NOT NULL THEN 'app'
           WHEN b.md.cluster_id IS NOT NULL THEN 'cluster'
           WHEN b.md.notebook_id IS NOT NULL THEN 'notebook'
           ELSE 'product' END AS resource_type,
      coalesce(b.md.job_id, b.md.dlt_pipeline_id, b.md.endpoint_name, b.md.app_id, b.md.cluster_id, b.md.notebook_id, b.product) AS resource_id,
      coalesce(b.md.job_run_id, b.sku_name) AS child_id,
      CAST(NULL AS STRING) AS statement_id,
      CAST(NULL AS STRING) AS driving_job_id,
      'billed' AS line_type,
      {{levels b.tags}} AS level_raw,
      b.usd, b.e_usd, b.c_usd, b.c_list_usd, b.dbus, b.unpriced_dbus,
      coalesce(b.md.job_run_id, b.sku_name) AS child_id_tagged,
      CAST(NULL AS STRING) AS statement_label,
      CAST(NULL AS STRING) AS kind,
      CAST(NULL AS STRING) AS executed_by,
      CAST(NULL AS TIMESTAMP) AS start_time,
      CAST(NULL AS BIGINT) AS task_ms,
      CAST(NULL AS STRING) AS client_application,
      CAST(NULL AS STRING) AS dbt_model,
      b.sku_name,
      'billed' AS cost_source,
      -- the Unity Catalog object a per-object charge is for (data quality monitoring, data classification): "table:<id>" etc.
      CASE WHEN b.md.table_id IS NOT NULL THEN concat('table:', b.md.table_id)
           WHEN b.md.schema_id IS NOT NULL THEN concat('schema:', b.md.schema_id)
           WHEN b.md.catalog_id IS NOT NULL THEN concat('catalog:', b.md.catalog_id) END AS uc_object
    FROM billed_list b
    WHERE b.md.warehouse_id IS NULL
    UNION ALL
    SELECT
      a.workspace_id, CAST(a.hr AS DATE), a.hr, a.product,
      'warehouse', a.warehouse_id,
      -- grouping key when no tag level is fixed by the path (By product / any non-tag view)
      CASE WHEN a.line_type = 'wh_idle' THEN 'Idle' ELSE {{split_key q, size(from_json(:path_json, 'array<string>'))}} END,
      a.statement_id, q.driving_job_id, a.line_type,
      zip_with({{levels q.qtags}}, {{levels a.wh_tags}}, (qv, wv) -> coalesce(qv, wv)),
      a.usd, a.e_usd, a.c_usd, a.c_list_usd, a.dbus, a.unpriced_dbus,
      -- grouping key when every tag level is fixed by the path (inside a tag group, resources sit at full depth)
      CASE WHEN a.line_type = 'wh_idle' THEN 'Idle' ELSE {{split_key q, size(from_json(:levels_json, 'array<array<string>>'))}} END,
      CASE WHEN a.line_type = 'wh_query' THEN {{statement_label q}} END,
      CASE WHEN a.line_type = 'wh_query' THEN {{query_kind q}} END,
      q.executed_by, q.start_time, q.task_ms, q.client_application,
      try_element_at(q.qtags, '@@dbt_model_name'),
      a.sku_name,
      a.cost_source,
      CAST(NULL AS STRING)
    FROM wh_alloc a
    LEFT JOIN wh_queries q
      ON q.workspace_id = a.workspace_id AND q.statement_id = a.statement_id
  ) x
),
cost_lines AS (
  SELECT * EXCEPT (usd), {{net l}} AS usd FROM cost_lines_list l
)
