-- @param basis STRING = list
-- @param discount_pct DOUBLE
-- @param date_from DATE
-- @param date_to DATE
-- @param workspace_ids STRING
-- @param levels_json STRING = []
-- @param split_chain_json STRING = []
-- GENERATED from config/queries-src/inflight.sql by tools/build-queries.ts. Do not edit.
-- Estimated cost of work since each workspace's billing data ends ("not yet billed"). Billing lands hours late; job runs,
-- warehouse up-time and the last billed hours are fresher, so this prices them at each resource's own recent rate.
-- It always reads system tables (it is about the newest hours, which the stored tables do not have yet). The server runs
-- it at most every 30 minutes and shares the result (server/inflight.ts). One run serves every view: rows are per workspace
-- and carry both prices (usd_list, usd_net), so the workspace filter and the List/Discounted switch apply in the browser.
-- The window shrinks as billing lands, so estimates disappear on their own once the real cost is billed.
-- History: :date_from .. :date_to (the server sends the last 14 days).
WITH
-- sent with every request (shared parameter builder); not needed here
unused_params AS (SELECT :levels_json AS levels_json, :split_chain_json AS split_chain_json),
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
-- Where billing ends. Products land at different times (Apps can trail SQL by hours), so each product gets its own cutoff:
-- its last billed hour if it billed within 6 hours of the workspace's newest billing (it is lagging), otherwise the
-- workspace's (it is idle, and new work after that cutoff is not billed yet).
ws_wm AS (SELECT workspace_id, max(usage_end_time) AS wm FROM billed_list GROUP BY workspace_id),
wm_p AS (
  SELECT p.workspace_id, p.product,
         CASE WHEN p.last_end >= w.wm - INTERVAL 6 HOURS THEN p.last_end ELSE w.wm END AS wm
  FROM (SELECT workspace_id, product, max(usage_end_time) AS last_end FROM billed_list GROUP BY 1, 2) p
  JOIN ws_wm w ON w.workspace_id = p.workspace_id
),
billed_r AS (
  -- both prices: list, and discounted (contract price where the SKU has one, else promotional less the flat discount)
  SELECT b.*, b.c_usd + (b.e_usd - b.c_list_usd) * (1 - CAST(:discount_pct AS DOUBLE) / 100) AS net_usd,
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
         b.md.table_id, b.md.schema_id, b.md.catalog_id, b.product) AS resource_id
  FROM billed_list b
),
-- Jobs: run time since the cutoff (job_run_timeline is minutes behind) x the job's billed $ per run-hour over the history.
job_runs AS (
  SELECT t.workspace_id, CAST(t.job_id AS STRING) AS job_id, t.period_start_time AS ps, t.period_end_time AS pe
  FROM system.lakeflow.job_run_timeline t
  WHERE t.period_start_time >= CAST(:date_from AS TIMESTAMP)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), t.workspace_id))
),
job_rate AS (
  SELECT c.workspace_id, c.resource_id AS job_id, c.usd / h.hours AS list_per_hour, c.net_usd / h.hours AS net_per_hour
  FROM (SELECT workspace_id, resource_id, sum(usd) AS usd, sum(net_usd) AS net_usd FROM billed_r WHERE resource_type = 'job' GROUP BY 1, 2) c
  JOIN (SELECT r.workspace_id, r.job_id, sum(unix_seconds(r.pe) - unix_seconds(r.ps)) / 3600D AS hours
        FROM job_runs r JOIN ws_wm wm ON wm.workspace_id = r.workspace_id WHERE r.pe <= wm.wm GROUP BY 1, 2) h
    ON h.workspace_id = c.workspace_id AND h.job_id = c.resource_id AND h.hours > 0
),
job_est AS (
  SELECT r.workspace_id, 'job' AS resource_type, r.job_id AS resource_id, min(wm.wm) AS cutoff,
         sum(greatest(0, unix_seconds(r.pe) - unix_seconds(greatest(r.ps, wm.wm)))) / 3600D AS hours
  FROM job_runs r
  JOIN (SELECT w.workspace_id, coalesce(p.wm, w.wm) AS wm FROM ws_wm w LEFT JOIN wm_p p ON p.workspace_id = w.workspace_id AND p.product = 'JOBS') wm
    ON wm.workspace_id = r.workspace_id
  WHERE r.pe > wm.wm
  GROUP BY 1, 2, 3
),
-- Warehouses: up-time since the cutoff (warehouse_events) x the warehouse's billed $ per billed hour over the history.
wh_ev AS (
  SELECT e.workspace_id, e.warehouse_id, e.event_type, e.cluster_count, e.event_time AS es,
         coalesce(lead(e.event_time) OVER (PARTITION BY e.workspace_id, e.warehouse_id ORDER BY e.event_time), current_timestamp()) AS ee
  FROM system.compute.warehouse_events e
  WHERE e.event_time >= current_timestamp() - INTERVAL 3 DAYS
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), e.workspace_id))
),
wh_rate AS (
  SELECT workspace_id, resource_id AS warehouse_id, sum(usd) / count(DISTINCT hr) AS list_per_hour, sum(net_usd) / count(DISTINCT hr) AS net_per_hour
  FROM billed_r WHERE resource_type = 'warehouse' AND usd > 0 GROUP BY 1, 2
),
wh_est AS (
  SELECT v.workspace_id, 'warehouse' AS resource_type, v.warehouse_id AS resource_id, min(wm.wm) AS cutoff,
         sum(greatest(0, unix_seconds(v.ee) - unix_seconds(greatest(v.es, wm.wm)))) / 3600D AS hours
  FROM wh_ev v
  JOIN (SELECT w.workspace_id, coalesce(p.wm, w.wm) AS wm FROM ws_wm w LEFT JOIN wm_p p ON p.workspace_id = w.workspace_id AND p.product = 'SQL') wm
    ON wm.workspace_id = v.workspace_id
  WHERE v.ee > wm.wm AND v.event_type NOT IN ('STOPPING', 'STOPPED') AND coalesce(v.cluster_count, 1) > 0
  GROUP BY 1, 2, 3
),
-- Everything else that bills while it is up (apps, endpoints, clusters, pipelines, product-level): if it billed in the
-- last billed hour, assume it keeps billing at its average over the last 3 billed hours.
run_rate AS (
  SELECT b.workspace_id, b.resource_type, b.resource_id, min(wm.wm) AS cutoff, sum(b.usd) / 3D AS list_per_hour, sum(b.net_usd) / 3D AS net_per_hour,
         max(b.hr) = date_trunc('HOUR', min(wm.wm) - INTERVAL 1 MINUTE) AS still_up
  FROM billed_r b JOIN wm_p wm ON wm.workspace_id = b.workspace_id AND wm.product = b.product
  WHERE b.resource_type NOT IN ('job', 'warehouse') AND b.hr >= wm.wm - INTERVAL 3 HOURS
  GROUP BY 1, 2, 3
),
est AS (
  SELECT e.workspace_id, e.resource_type, e.resource_id, e.cutoff, e.hours, r.list_per_hour * e.hours AS usd_list, r.net_per_hour * e.hours AS usd_net,
         'run time × the job’s recent $ per run-hour' AS method
  FROM job_est e JOIN job_rate r ON r.workspace_id = e.workspace_id AND r.job_id = e.resource_id
  UNION ALL
  SELECT e.workspace_id, e.resource_type, e.resource_id, e.cutoff, e.hours, r.list_per_hour * e.hours, r.net_per_hour * e.hours, 'up-time × the warehouse’s recent $ per hour'
  FROM wh_est e JOIN wh_rate r ON r.workspace_id = e.workspace_id AND r.warehouse_id = e.resource_id
  UNION ALL
  SELECT r.workspace_id, r.resource_type, r.resource_id, r.cutoff, (unix_seconds(current_timestamp()) - unix_seconds(r.cutoff)) / 3600D,
         r.list_per_hour * (unix_seconds(current_timestamp()) - unix_seconds(r.cutoff)) / 3600D,
         r.net_per_hour * (unix_seconds(current_timestamp()) - unix_seconds(r.cutoff)) / 3600D, 'still running: its rate over the last 3 billed hours'
  FROM run_rate r
  WHERE r.still_up AND r.list_per_hour > 0
),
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
SELECT e.workspace_id, e.resource_type, e.resource_id, concat(e.workspace_id, ':', e.resource_type, ':', e.resource_id) AS key,
       coalesce(nm.name, e.resource_id) AS label, e.method, e.hours, e.usd_list, e.usd_net,
       CAST(e.cutoff AS STRING) AS billed_through, CAST(current_timestamp() AS STRING) AS computed_at
FROM est e
LEFT JOIN names nm ON nm.workspace_id = e.workspace_id AND nm.resource_type = e.resource_type AND nm.resource_id = e.resource_id
WHERE e.usd_list > 0.0001
ORDER BY e.usd_list DESC
