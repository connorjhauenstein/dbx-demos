-- @param warehouse_id STRING
-- @param executed_by STRING
-- @param split_key STRING
-- @param search STRING
-- @param status STRING
WITH
-- @include all_lines
,
-- @include names
,
-- @include query_status
,
-- a query that ran across hours has one cost line per hour; sum them per statement
per_stmt AS (
  SELECT workspace_id, statement_id, resource_id AS warehouse_id, child_id AS split_key,
         max(statement_label) AS label, max(kind) AS kind, max(executed_by) AS executed_by,
         min(start_time) AS start_time, max(task_ms) AS task_ms,
         sum(usd) AS usd, sum(dbus) AS dbus,
         -- attributed = Databricks' own per-query cost (the billing attributed_cost table); estimated = the app's split
         CASE WHEN min(cost_source) = max(cost_source) THEN max(cost_source) ELSE 'mixed' END AS cost_source
  FROM cost_lines
  WHERE line_type = 'wh_query' AND statement_id IS NOT NULL
  GROUP BY workspace_id, statement_id, resource_id, child_id
)
SELECT s.statement_id AS key,
       s.label,
       s.kind,
       s.warehouse_id,
       coalesce(nm.name, s.warehouse_id) AS warehouse_name,
       s.workspace_id,
       s.executed_by,
       pn.name AS executed_by_name,
       CAST(s.start_time AS STRING) AS start_time,
       s.task_ms,
       s.split_key,
       s.usd,
       s.dbus,
       s.cost_source,
       -- how the query ended: only failures and cancellations are recorded, everything else finished
       coalesce(qs.execution_status, 'FINISHED') AS status,
       qs.error_message
FROM per_stmt s
LEFT JOIN query_status qs ON qs.workspace_id = s.workspace_id AND qs.statement_id = s.statement_id
LEFT JOIN names nm ON nm.workspace_id = s.workspace_id AND nm.resource_type = 'warehouse' AND nm.resource_id = s.warehouse_id
-- an app's id is the identity it runs queries as
LEFT JOIN (SELECT resource_id, max(name) AS name FROM names WHERE resource_type = 'app' GROUP BY resource_id) pn ON pn.resource_id = s.executed_by
WHERE (:warehouse_id = '' OR s.warehouse_id = :warehouse_id)
  AND (:executed_by = '' OR s.executed_by = :executed_by)
  AND (:split_key = '' OR s.split_key = :split_key)
  -- instr(), not LIKE: % and _ in the search text must match literally (label = query text, or id/user/time when redacted)
  AND (:search = '' OR instr(lower(s.label), lower(:search)) > 0)
  AND (:status = '' OR coalesce(qs.execution_status, 'FINISHED') = :status)
ORDER BY s.usd DESC
LIMIT 200
