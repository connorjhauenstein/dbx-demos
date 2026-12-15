-- @param basis STRING = list
-- @param discount_pct DOUBLE
-- @param date_from DATE
-- @param date_to DATE
-- @param workspace_ids STRING
-- @param levels_json STRING = []
-- @param split_chain_json STRING = []
-- @param path_json STRING = []
-- @param product STRING
-- @param sku STRING
-- @param table_name STRING
-- GENERATED from config/queries-src/table_upstream.sql by tools/build-queries.ts. Do not edit.
-- What powers a table: the tables upstream of it in lineage (up to 5 levels) and, for each, its own cost and writers.
-- Costs are each table's own (as on the Tables page); nothing is rolled up or shared, so they are never double counted.
WITH RECURSIVE
-- Usage priced three ways, split alike by the allocation:
--   usd         list (sticker) price, pricing.default
--   e_usd       effective price: list after promotions, pricing.effective_list (what attributed_cost uses)
--   c_usd       contract price for SKUs the account has one for (system.billing.account_prices), else 0;
--   c_list_usd  the effective-price cost of that same contract-priced usage, which c_usd replaces
billed_list AS (
  SELECT
    u.workspace_id,
    u.usage_date,
    date_trunc('HOUR', u.usage_start_time) AS hr,
    u.usage_end_time,
    u.billing_origin_product AS product,
    u.sku_name,
    CAST(u.usage_quantity AS DOUBLE) AS dbus,
    CASE WHEN p.sku_name IS NULL THEN 0D ELSE CAST(u.usage_quantity * p.pricing.default AS DOUBLE) END AS usd,
    CASE WHEN p.sku_name IS NULL THEN 0D ELSE CAST(u.usage_quantity * p.pricing.effective_list.default AS DOUBLE) END AS e_usd,
    CASE WHEN p.sku_name IS NULL OR a.sku_name IS NULL THEN 0D ELSE CAST(u.usage_quantity * a.pricing.default AS DOUBLE) END AS c_usd,
    CASE WHEN p.sku_name IS NULL OR a.sku_name IS NULL THEN 0D ELSE CAST(u.usage_quantity * p.pricing.effective_list.default AS DOUBLE) END AS c_list_usd,
    CASE WHEN p.sku_name IS NULL THEN CAST(u.usage_quantity AS DOUBLE) ELSE 0D END AS unpriced_dbus,
    u.usage_metadata AS md,
    coalesce(u.custom_tags, CAST(map() AS MAP<STRING, STRING>)) AS tags
  FROM system.billing.usage u
  LEFT JOIN system.billing.list_prices p
    ON  u.sku_name = p.sku_name
    AND u.cloud = p.cloud
    AND u.usage_unit = p.usage_unit
    AND u.usage_end_time > p.price_start_time
    AND (p.price_end_time IS NULL OR u.usage_end_time <= p.price_end_time)
  LEFT JOIN system.billing.account_prices a
    ON  u.account_id = a.account_id
    AND u.sku_name = a.sku_name
    AND u.cloud = a.cloud
    AND u.usage_unit = a.usage_unit
    AND u.usage_end_time > a.price_start_time
    AND (a.price_end_time IS NULL OR u.usage_end_time <= a.price_end_time)
  WHERE u.usage_date BETWEEN CAST(:date_from AS DATE) AND CAST(:date_to AS DATE)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), u.workspace_id))
),
-- usd on the chosen price basis (macro m_net). List: the sticker price. Discounted: the contract price where the SKU has
-- one; elsewhere the promotional (effective) price less the flat discount (discount_pct). The three columns are additive, so this stays exact after the warehouse-hour
-- split and the lines still add up to the bill.
billed AS (
  SELECT * EXCEPT (usd), CASE WHEN :basis = 'net' THEN b.c_usd + (b.e_usd - b.c_list_usd) * (1 - CAST(:discount_pct AS DOUBLE) / 100) ELSE b.usd END AS usd FROM billed_list b
)
,
wh_queries AS (
  SELECT
    q.workspace_id,
    q.compute.warehouse_id AS warehouse_id,
    q.statement_id,
    q.start_time,
    coalesce(q.end_time, q.start_time) AS end_time,
    coalesce(q.total_task_duration_ms, 0) AS task_ms,
    coalesce(q.execution_duration_ms, 0) AS exec_ms,
    coalesce(q.query_tags, CAST(map() AS MAP<STRING, STRING>)) AS qtags,
    q.client_application,
    q.executed_by,
    q.query_source.job_info.job_id AS driving_job_id,
    left(q.statement_text, 500) AS statement_preview
  FROM system.query.history q
  WHERE q.compute.warehouse_id IS NOT NULL
    AND q.start_time >= CAST(:date_from AS TIMESTAMP) - INTERVAL 1 DAY
    AND q.start_time <  CAST(:date_to AS TIMESTAMP) + INTERVAL 1 DAY
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), q.workspace_id))
)
,
-- weighting: overlap
--
-- CONTRACT: produce CTE q_hour_weight(workspace_id, warehouse_id, statement_id, hr TIMESTAMP, w DOUBLE, busy_ms DOUBLE)
--   from wh_queries (start_time, end_time, task_ms, exec_ms). One row per query per hour it is charged to.
--   w       how the hour's query-attributable $ is split between queries: compute actually used (task_ms), spread over
--           the hours the query was executing in, in proportion to how much of its execution window fell inside each.
--           A 3-hour dbt model is charged to all three hours; a query that only waited in the queue during an hour gets
--           w = 0 there. A query with no execution window falls back to its whole start-to-end span. Zero-work queries get w = 0.
--   busy_ms how much of the hour this query keeps the warehouse busy that no earlier query already did: the part of its
--           execution window [end_time - exec_ms, end_time] inside the hour, minus overlap with queries that began
--           executing first. Σbusy_ms per warehouse-hour is the time the warehouse was executing anything, ≤ 1 hour.
--   wh_alloc charges queries hour $ × Σbusy_ms / 1 hour (split by w); the rest of the hour is Idle. A 2 s query on a
--   warehouse that stayed up for an hour is therefore charged for 2 s, not for the hour.
q_hour_weight AS (
  SELECT workspace_id, warehouse_id, statement_id, hr, w,
         CAST(greatest(0, unix_millis(ce) - unix_millis(greatest(cs, coalesce(prev_end, cs)))) AS DOUBLE) AS busy_ms
  FROM (
    SELECT *, max(ce) OVER (PARTITION BY workspace_id, warehouse_id, hr ORDER BY cs, statement_id
                            ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS prev_end
    FROM (
      -- cs/ce: the part of the execution window inside this hour (zero-length when the query only waited in it)
      SELECT workspace_id, warehouse_id, statement_id, hr, cs, ce,
             CAST(task_ms AS DOUBLE) * CASE
               WHEN exec_len > 0 THEN (unix_millis(ce) - unix_millis(cs)) / exec_len
               ELSE (unix_millis(least(end_time, hr + INTERVAL 1 HOUR)) - unix_millis(greatest(start_time, hr)))
                    / greatest(unix_millis(end_time) - unix_millis(start_time), 1)
             END AS w
      FROM (
        SELECT workspace_id, warehouse_id, statement_id, hr, task_ms, start_time, end_time,
               unix_millis(end_time) - unix_millis(xs) AS exec_len,
               least(greatest(xs, hr), hr + INTERVAL 1 HOUR) AS cs,
               greatest(least(end_time, hr + INTERVAL 1 HOUR), least(greatest(xs, hr), hr + INTERVAL 1 HOUR)) AS ce
        FROM (
          SELECT workspace_id, warehouse_id, statement_id, hr, task_ms, start_time, end_time,
                 greatest(timestamp_millis(unix_millis(end_time) - exec_ms), start_time) AS xs
          FROM wh_queries
          LATERAL VIEW explode(sequence(date_trunc('HOUR', start_time), date_trunc('HOUR', end_time), INTERVAL 1 HOUR)) h AS hr
        )
      )
    )
  )
)
,
wh_hour AS (
  SELECT workspace_id, md.warehouse_id AS warehouse_id, hr, product, sku_name,
         sum(usd) AS usd, sum(e_usd) AS e_usd, sum(c_usd) AS c_usd, sum(c_list_usd) AS c_list_usd, sum(dbus) AS dbus, sum(unpriced_dbus) AS unpriced_dbus,
         -- the whole hour's bill across SKUs at the effective price (the price attributed_cost uses): shares are taken of this,
         -- then applied to each SKU row, so nothing is counted twice
         sum(sum(e_usd)) OVER (PARTITION BY workspace_id, md.warehouse_id, hr) AS hour_usd,
         max_by(tags, usage_end_time) AS wh_tags
  FROM billed_list
  WHERE md.warehouse_id IS NOT NULL
  GROUP BY workspace_id, md.warehouse_id, hr, product, sku_name
),
wh_hour_weight AS (
  -- busy = share of the hour the warehouse was executing anything; only that share of the hour's bill goes to queries.
  SELECT workspace_id, warehouse_id, hr, sum(w) AS tw, least(1D, sum(busy_ms) / 3600000D) AS busy
  FROM q_hour_weight
  GROUP BY workspace_id, warehouse_id, hr
),
-- Databricks' own per-query cost (system.billing.attributed_cost: active warehouse usage at list price), used wherever it
-- covers a warehouse-hour. It lags billing by about an hour and starts when the account got the table; hours it does not
-- cover keep the estimate below.
native_stmt AS (
  SELECT workspace_id, usage_metadata.sql.warehouse_id AS warehouse_id, usage_metadata.sql.statement_id AS statement_id,
         sum(CAST(active_usage_list_cost AS DOUBLE)) AS usd, max(end_time) AS end_time
  FROM system.billing.attributed_cost
  WHERE usage_metadata.sql.statement_id IS NOT NULL
    AND usage_date BETWEEN date_sub(CAST(:date_from AS DATE), 1) AND date_add(CAST(:date_to AS DATE), 1)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
  GROUP BY 1, 2, 3
),
native_hour AS (
  -- spread over the hours the query ran in by the same weights the estimate uses; no query-history row: its end hour
  SELECT n.workspace_id, n.warehouse_id, coalesce(q.hr, date_trunc('HOUR', n.end_time)) AS hr, n.statement_id,
         n.usd * coalesce(q.w / nullif(sum(q.w) OVER (PARTITION BY n.workspace_id, n.statement_id), 0),
                          1D / count(*) OVER (PARTITION BY n.workspace_id, n.statement_id)) AS usd
  FROM native_stmt n
  LEFT JOIN q_hour_weight q ON q.workspace_id = n.workspace_id AND q.statement_id = n.statement_id
),
native_wh_hour AS (
  SELECT workspace_id, warehouse_id, hr, sum(usd) AS usd FROM native_hour GROUP BY 1, 2, 3
),
wh_share AS (
  -- Per query and hour, the share of the hour's bill it is charged: attributed hours use Databricks' cost (scaled down if it
  -- ever exceeds the bill, so lines still add up to billing); other hours charge the busy share, split by compute.
  SELECT h.workspace_id, h.warehouse_id, h.hr, h.product, h.sku_name, q.statement_id, 'estimated' AS cost_source, t.busy * q.w / t.tw AS share
  FROM wh_hour h
  JOIN wh_hour_weight t
    ON t.workspace_id = h.workspace_id AND t.warehouse_id = h.warehouse_id AND t.hr = h.hr AND t.tw > 0
  JOIN q_hour_weight q
    ON q.workspace_id = h.workspace_id AND q.warehouse_id = h.warehouse_id AND q.hr = h.hr
  -- hours Databricks attributes at $0 in total (cached or metadata-only queries) use the estimate too, as Idle does
  LEFT JOIN native_wh_hour nw
    ON nw.workspace_id = h.workspace_id AND nw.warehouse_id = h.warehouse_id AND nw.hr = h.hr AND nw.usd > 0
  WHERE nw.hr IS NULL
  UNION ALL
  SELECT h.workspace_id, h.warehouse_id, h.hr, h.product, h.sku_name, n.statement_id, 'attributed', n.usd / greatest(h.hour_usd, nw.usd)
  FROM wh_hour h
  JOIN native_wh_hour nw
    ON nw.workspace_id = h.workspace_id AND nw.warehouse_id = h.warehouse_id AND nw.hr = h.hr AND nw.usd > 0
  JOIN native_hour n
    ON n.workspace_id = h.workspace_id AND n.warehouse_id = h.warehouse_id AND n.hr = h.hr
),
wh_alloc AS (
  SELECT h.workspace_id, h.warehouse_id, h.hr, h.product, h.sku_name, h.wh_tags, s.statement_id, 'wh_query' AS line_type, s.cost_source,
         h.usd * s.share AS usd, h.e_usd * s.share AS e_usd, h.c_usd * s.share AS c_usd, h.c_list_usd * s.share AS c_list_usd,
         h.dbus * s.share AS dbus, h.unpriced_dbus * s.share AS unpriced_dbus
  FROM wh_hour h
  JOIN wh_share s
    ON s.workspace_id = h.workspace_id AND s.warehouse_id = h.warehouse_id AND s.hr = h.hr AND s.product = h.product
   AND s.sku_name <=> h.sku_name
  UNION ALL
  -- Idle = the part of the hour's bill no query was charged: the whole bill of an hour with no query work.
  SELECT workspace_id, warehouse_id, hr, product, sku_name, wh_tags, CAST(NULL AS STRING), 'wh_idle', cost_source,
         usd * idle, e_usd * idle, c_usd * idle, c_list_usd * idle, dbus * idle, unpriced_dbus * idle
  FROM (
    SELECT h.*,
           CASE WHEN nw.hr IS NOT NULL THEN 'attributed' ELSE 'estimated' END AS cost_source,
           CASE WHEN nw.hr IS NOT NULL THEN 1 - least(1D, nw.usd / greatest(h.hour_usd, 1e-12))
                ELSE 1 - CASE WHEN t.tw > 0 THEN t.busy ELSE 0D END END AS idle
    FROM wh_hour h
    LEFT JOIN wh_hour_weight t
      ON t.workspace_id = h.workspace_id AND t.warehouse_id = h.warehouse_id AND t.hr = h.hr
    LEFT JOIN native_wh_hour nw
      ON nw.workspace_id = h.workspace_id AND nw.warehouse_id = h.warehouse_id AND nw.hr = h.hr AND nw.usd > 0
  )
  WHERE idle > 0
)
,
-- Lines at list price plus their contract-priced share (see billed); cost_lines below puts usd on the chosen price basis.
cost_lines_list AS (
  SELECT x.*, transform(x.level_raw, v -> coalesce(v, '(untagged)')) AS level_vals
  FROM (
    SELECT
      b.workspace_id, b.usage_date, b.hr, b.product,
      -- Which resource a billing row is for (with m_resource_id): the first id billing records, in this order. Adding a product
-- with its own id = one line here and in m_resource_id (then rebuild the stored history). No id: one line per product.
CASE WHEN b.md.job_id IS NOT NULL THEN 'job'
     WHEN b.md.warehouse_id IS NOT NULL THEN 'warehouse'
     WHEN b.md.dlt_pipeline_id IS NOT NULL THEN 'pipeline'
     WHEN b.md.endpoint_name IS NOT NULL THEN 'endpoint'
     WHEN b.md.app_id IS NOT NULL THEN 'app'
     WHEN b.md.cluster_id IS NOT NULL THEN 'cluster'
     WHEN b.md.notebook_id IS NOT NULL THEN 'notebook'
     WHEN b.md.project_id IS NOT NULL THEN 'lakebase'
     WHEN b.md.genie IS NOT NULL THEN 'genie'
     WHEN b.md.ai_runtime_workload_id IS NOT NULL THEN 'ai_runtime'
     WHEN b.md.table_id IS NOT NULL THEN 'table'
     WHEN b.md.schema_id IS NOT NULL THEN 'schema'
     WHEN b.md.catalog_id IS NOT NULL THEN 'catalog'
     ELSE 'product' END AS resource_type,
      -- The id that goes with m_resource_type (same order). Genie: the agent, else the surface (GENIE_CODE, GENIE_ONE, ...).
coalesce(b.md.job_id, b.md.warehouse_id, b.md.dlt_pipeline_id, b.md.endpoint_name, b.md.app_id, b.md.cluster_id,
         b.md.notebook_id, b.md.project_id, b.md.genie.agent_id, b.md.genie.surface, b.md.ai_runtime_workload_id,
         b.md.table_id, b.md.schema_id, b.md.catalog_id, b.product) AS resource_id,
      coalesce(b.md.job_run_id, b.sku_name) AS child_id,
      CAST(NULL AS STRING) AS statement_id,
      CAST(NULL AS STRING) AS driving_job_id,
      'billed' AS line_type,
      transform(
  from_json(:levels_json, 'array<array<string>>'),
  aliases -> nullif(trim(try_element_at(
    array_sort(filter(
      map_entries(coalesce(b.tags, CAST(map() AS MAP<STRING, STRING>))),
      e -> array_contains(aliases, lower(e.key))
    )), 1).value), '')
) AS level_raw,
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
      CASE WHEN a.line_type = 'wh_idle' THEN 'Idle' ELSE coalesce(
  try_element_at(
    filter(
      transform(
        -- Skip `tag:<key>` entries for hierarchy levels the current tag path already fixes (by key or alias):
        -- inside cost_function/cost_service, a warehouse slice should split by dbt model, not repeat the breadcrumb.
        filter(from_json(:split_chain_json, 'array<string>'), c -> NOT (
          c LIKE 'tag:%' AND array_contains(
            flatten(slice(from_json(:levels_json, 'array<array<string>>'), 1, size(from_json(:path_json, 'array<string>')))),
            lower(substr(c, 5))))),
        c ->
        CASE
          WHEN c LIKE 'tag:%' THEN concat(substr(c, 5), ': ', nullif(trim(try_element_at(
            array_sort(filter(map_entries(coalesce(q.qtags, CAST(map() AS MAP<STRING, STRING>))),
              e -> lower(e.key) = lower(substr(c, 5)))), 1).value), ''))
          WHEN c = 'client_application' THEN concat('client: ', nullif(trim(q.client_application), ''))
          WHEN c = 'executed_by' THEN concat('user: ', nullif(trim(q.executed_by), ''))
        END),
      k -> k IS NOT NULL),
    1),
  '(other)') END,
      a.statement_id, q.driving_job_id, a.line_type,
      zip_with(transform(
  from_json(:levels_json, 'array<array<string>>'),
  aliases -> nullif(trim(try_element_at(
    array_sort(filter(
      map_entries(coalesce(q.qtags, CAST(map() AS MAP<STRING, STRING>))),
      e -> array_contains(aliases, lower(e.key))
    )), 1).value), '')
), transform(
  from_json(:levels_json, 'array<array<string>>'),
  aliases -> nullif(trim(try_element_at(
    array_sort(filter(
      map_entries(coalesce(a.wh_tags, CAST(map() AS MAP<STRING, STRING>))),
      e -> array_contains(aliases, lower(e.key))
    )), 1).value), '')
), (qv, wv) -> coalesce(qv, wv)),
      a.usd, a.e_usd, a.c_usd, a.c_list_usd, a.dbus, a.unpriced_dbus,
      -- grouping key when every tag level is fixed by the path (inside a tag group, resources sit at full depth)
      CASE WHEN a.line_type = 'wh_idle' THEN 'Idle' ELSE coalesce(
  try_element_at(
    filter(
      transform(
        -- Skip `tag:<key>` entries for hierarchy levels the current tag path already fixes (by key or alias):
        -- inside cost_function/cost_service, a warehouse slice should split by dbt model, not repeat the breadcrumb.
        filter(from_json(:split_chain_json, 'array<string>'), c -> NOT (
          c LIKE 'tag:%' AND array_contains(
            flatten(slice(from_json(:levels_json, 'array<array<string>>'), 1, size(from_json(:levels_json, 'array<array<string>>')))),
            lower(substr(c, 5))))),
        c ->
        CASE
          WHEN c LIKE 'tag:%' THEN concat(substr(c, 5), ': ', nullif(trim(try_element_at(
            array_sort(filter(map_entries(coalesce(q.qtags, CAST(map() AS MAP<STRING, STRING>))),
              e -> lower(e.key) = lower(substr(c, 5)))), 1).value), ''))
          WHEN c = 'client_application' THEN concat('client: ', nullif(trim(q.client_application), ''))
          WHEN c = 'executed_by' THEN concat('user: ', nullif(trim(q.executed_by), ''))
        END),
      k -> k IS NOT NULL),
    1),
  '(other)') END,
      CASE WHEN a.line_type = 'wh_query' THEN coalesce(
  nullif(nullif(trim(q.statement_preview), ''), '<REDACTED>'),
  concat('Query ', left(q.statement_id, 8), ' · ', coalesce(q.executed_by, '?'), ' · ', date_format(q.start_time, 'yyyy-MM-dd HH:mm:ss'))
) END,
      CASE WHEN a.line_type = 'wh_query' THEN CASE
  WHEN try_element_at(q.qtags, '@@dbt_model_name') IS NOT NULL OR lower(q.client_application) LIKE '%dbt%' THEN 'dbt'
  WHEN lower(q.client_application) LIKE '%dashboard%' THEN 'dashboard'
  WHEN lower(q.client_application) LIKE '%genie%' THEN 'genie'
  WHEN lower(q.client_application) LIKE '%sql editor%' THEN 'sql_editor'
  WHEN lower(q.client_application) LIKE '%notebook%' THEN 'notebook'
  WHEN q.driving_job_id IS NOT NULL OR lower(q.client_application) LIKE '%job%' THEN 'job'
  ELSE 'other'
END END,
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
  SELECT * EXCEPT (usd), CASE WHEN :basis = 'net' THEN l.c_usd + (l.e_usd - l.c_list_usd) * (1 - CAST(:discount_pct AS DOUBLE) / 100) ELSE l.usd END AS usd FROM cost_lines_list l
)
,
in_scope AS (
  SELECT *
  FROM cost_lines
  WHERE slice(level_vals, 1, size(from_json(:path_json, 'array<string>'))) = from_json(:path_json, 'array<string>')
    AND (:product = '' OR product = :product)
    AND (:sku = '' OR coalesce(sku_name, '') = :sku)
)
,
names AS (
  SELECT workspace_id, 'job' AS resource_type, job_id AS resource_id, max_by(name, change_time) AS name
  FROM system.lakeflow.jobs
  WHERE (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
  GROUP BY workspace_id, job_id
  UNION ALL
  -- Jobs system.lakeflow.jobs no longer has (e.g. its workspace was deleted): billing records carry the job's name too.
  SELECT u.workspace_id, 'job', u.usage_metadata.job_id, max_by(u.usage_metadata.job_name, u.usage_end_time)
  FROM system.billing.usage u
  LEFT ANTI JOIN system.lakeflow.jobs j ON j.workspace_id = u.workspace_id AND j.job_id = u.usage_metadata.job_id
  WHERE u.usage_metadata.job_id IS NOT NULL AND u.usage_metadata.job_name IS NOT NULL
    AND u.usage_date >= date_sub(current_date(), 365)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), u.workspace_id))
  GROUP BY u.workspace_id, u.usage_metadata.job_id
  UNION ALL
  SELECT workspace_id, 'warehouse', warehouse_id, max_by(warehouse_name, change_time)
  FROM system.compute.warehouses
  WHERE (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
  GROUP BY workspace_id, warehouse_id
  UNION ALL
  SELECT workspace_id, 'pipeline', pipeline_id, max_by(name, change_time)
  FROM system.lakeflow.pipelines
  WHERE (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
  GROUP BY workspace_id, pipeline_id
  UNION ALL
  SELECT workspace_id, 'cluster', cluster_id, max_by(cluster_name, change_time)
  FROM system.compute.clusters
  WHERE (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
  GROUP BY workspace_id, cluster_id
  UNION ALL
  -- Apps have no system table of their own; billing records carry the app's name. An app's id is also the identity
  -- it queries as, so this names app service principals in "Run by" too.
  SELECT workspace_id, 'app', usage_metadata.app_id, max_by(usage_metadata.app_name, usage_end_time)
  FROM system.billing.usage
  WHERE usage_metadata.app_id IS NOT NULL AND usage_metadata.app_name IS NOT NULL
    AND usage_date >= date_sub(current_date(), 365)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
  GROUP BY workspace_id, usage_metadata.app_id
  UNION ALL
  -- Serverless notebooks have no system table either; billing records carry the notebook's path.
  SELECT workspace_id, 'notebook', usage_metadata.notebook_id, max_by(usage_metadata.notebook_path, usage_end_time)
  FROM system.billing.usage
  WHERE usage_metadata.notebook_id IS NOT NULL AND usage_metadata.notebook_path IS NOT NULL
    AND usage_date >= date_sub(current_date(), 365)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
  GROUP BY workspace_id, usage_metadata.notebook_id
  UNION ALL
  -- Lakebase projects have no system table of names; the audit log records them whenever the Lakebase API returns a
  -- project (uid = the project_id on the bill).
  SELECT workspace_id, 'lakebase', p.uid, max_by(coalesce(p.status.display_name, regexp_extract(p.name, '^projects/(.+)$', 1)), event_time)
  FROM (
    SELECT workspace_id, event_time, explode(coalesce(
             from_json(response.result, 'struct<projects:array<struct<uid:string,name:string,status:struct<display_name:string>>>>').projects,
             array(from_json(response.result, 'struct<uid:string,name:string,status:struct<display_name:string>>')))) AS p
    FROM system.access.audit
    WHERE service_name = 'postgres' AND action_name IN ('createProject', 'getProject', 'updateProject', 'listProjects')
      AND response.status_code = 200 AND event_date >= date_sub(current_date(), 365)
      AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
  )
  WHERE p.uid IS NOT NULL
  GROUP BY workspace_id, p.uid
  UNION ALL
  -- Unity Catalog objects billed by id (data quality monitoring, data classification, Databricks-managed storage). Those
  -- system tables have no workspace, so names are keyed by the workspaces whose bill carries each id.
  SELECT b.workspace_id, b.kind, b.id, n.name
  FROM (SELECT DISTINCT workspace_id,
               CASE WHEN usage_metadata.table_id IS NOT NULL THEN 'table'
                    WHEN usage_metadata.schema_id IS NOT NULL THEN 'schema' ELSE 'catalog' END AS kind,
               coalesce(usage_metadata.table_id, usage_metadata.schema_id, usage_metadata.catalog_id) AS id
        FROM system.billing.usage
        WHERE coalesce(usage_metadata.table_id, usage_metadata.schema_id, usage_metadata.catalog_id) IS NOT NULL
          AND usage_date >= date_sub(current_date(), 365)
          AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))) b
  JOIN (
    SELECT 'table' AS kind, table_id AS id, max_by(concat_ws('.', catalog_name, schema_name, table_name), snapshot_date) AS name
    FROM system.storage.table_metrics_history WHERE snapshot_date >= current_date() - 30 GROUP BY table_id
    UNION ALL
    SELECT 'schema', schema_id, max_by(concat_ws('.', catalog_name, schema_name), event_time)
    FROM system.data_quality_monitoring.table_results GROUP BY schema_id
    UNION ALL
    SELECT 'catalog', catalog_id, max(catalog_name) FROM (
      SELECT catalog_id, catalog_name FROM system.data_classification.results
      UNION ALL SELECT catalog_id, catalog_name FROM system.data_quality_monitoring.table_results)
    GROUP BY catalog_id
  ) n ON n.kind = b.kind AND n.id = b.id
)
,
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
-- Real storage dollars per table, from the cloud bill. Empty until an AWS cost export is wired in
-- (docs/AWS_STORAGE_COSTS.md): load CUR 2.0 into a table, then replace this SELECT with one that splits each
-- bucket/prefix's S3 storage and request cost over the date range across the tables stored there, by size.
-- Columns: tbl (lower-case catalog.schema.table) and usd (the range's total). The app shows a Storage column only when
-- this returns cost.
storage_cost AS (
  SELECT CAST(NULL AS STRING) AS tbl, CAST(NULL AS DOUBLE) AS usd WHERE false
)
,
table_cost AS (
  SELECT a.tbl,
         coalesce(w.query_write_usd, 0) AS query_write_usd,
         coalesce(w.job_write_usd, 0) AS job_write_usd,
         coalesce(w.pipeline_write_usd, 0) AS pipeline_write_usd,
         coalesce(p.usd, 0) AS po_usd,
         coalesce(mo.usd, 0) AS monitoring_usd,
         coalesce(s.bytes, 0) / 1e9 AS gb,
         coalesce(sc.usd, 0) AS storage_usd,
         coalesce(w.n_writers, 0) AS n_writers
  -- every table with a cost: writes, optimization, monitoring, or (once wired in) storage from the cloud bill
  FROM (
    SELECT tbl FROM w_agg
    UNION SELECT tbl FROM po_share
    UNION SELECT tbl FROM mon_share
    UNION SELECT tbl FROM storage_cost
  ) a
  LEFT JOIN w_agg w ON w.tbl = a.tbl
  LEFT JOIN po_share p ON p.tbl = a.tbl
  LEFT JOIN mon_share mo ON mo.tbl = a.tbl
  LEFT JOIN storage s ON s.tbl = a.tbl
  LEFT JOIN storage_cost sc ON sc.tbl = a.tbl
)
,
edges AS (
  SELECT DISTINCT lower(source_table_full_name) AS src, lower(target_table_full_name) AS dst
  FROM system.access.table_lineage
  WHERE source_table_full_name IS NOT NULL AND target_table_full_name IS NOT NULL
    AND lower(source_table_full_name) <> lower(target_table_full_name)
    AND event_date BETWEEN CAST(:date_from AS DATE) AND CAST(:date_to AS DATE)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
),
up (tbl, feeds, depth) AS (
  SELECT src, dst, 1 FROM edges WHERE dst = lower(:table_name)
  UNION ALL
  SELECT e.src, e.dst, u.depth + 1 FROM up u JOIN edges e ON e.dst = u.tbl WHERE u.depth < 5
),
nearest AS (
  -- a table can be reached by several paths (or a cycle): keep its shortest one
  SELECT tbl, min_by(feeds, depth) AS feeds, min(depth) AS depth FROM up WHERE tbl <> lower(:table_name) GROUP BY tbl
),
writer_label AS (
  SELECT ws.tbl, ws.writer_type,
         coalesce(nm.name, concat('dbt model: ', q.dbt_model), left(q.label, 120), ws.writer_id) AS label, sum(ws.usd) AS usd
  FROM write_share ws
  LEFT JOIN names nm ON nm.workspace_id = ws.workspace_id AND nm.resource_type = ws.writer_type AND nm.resource_id = ws.writer_id
  LEFT JOIN (
    SELECT workspace_id, statement_id, max(statement_label) AS label, max(dbt_model) AS dbt_model
    FROM cost_lines WHERE line_type = 'wh_query' AND statement_id IS NOT NULL GROUP BY workspace_id, statement_id
  ) q ON ws.writer_type = 'query' AND q.workspace_id = ws.workspace_id AND q.statement_id = ws.writer_id
  WHERE ws.tbl IN (SELECT tbl FROM nearest)
  GROUP BY 1, 2, 3
),
writers AS (
  -- each table's top 5 writers by write cost
  SELECT tbl, to_json(slice(transform(array_sort(collect_list(named_struct('neg', -usd, 'type', writer_type, 'label', label, 'usd', usd))),
                                      w -> named_struct('type', w.type, 'label', w.label, 'usd', w.usd)), 1, 5)) AS writers_json
  FROM writer_label GROUP BY tbl
)
SELECT n.tbl AS key, n.tbl AS label, n.feeds, n.depth,
       coalesce(c.query_write_usd + c.job_write_usd + c.pipeline_write_usd + c.po_usd + c.monitoring_usd + c.storage_usd, 0) AS usd,
       coalesce(c.query_write_usd + c.job_write_usd + c.pipeline_write_usd, 0) AS write_usd,
       coalesce(c.po_usd, 0) AS po_usd, coalesce(c.monitoring_usd, 0) AS monitoring_usd, coalesce(c.storage_usd, 0) AS storage_usd,
       w.writers_json
FROM nearest n
LEFT JOIN table_cost c ON c.tbl = n.tbl
LEFT JOIN writers w ON w.tbl = n.tbl
ORDER BY n.depth, usd DESC
LIMIT 200
