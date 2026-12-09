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
