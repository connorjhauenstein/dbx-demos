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
)
