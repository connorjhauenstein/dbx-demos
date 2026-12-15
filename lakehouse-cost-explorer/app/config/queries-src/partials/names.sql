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
