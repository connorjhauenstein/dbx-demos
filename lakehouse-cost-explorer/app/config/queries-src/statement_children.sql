-- @param workspace_id STRING
-- @param warehouse_id STRING
-- @param split_key STRING
WITH
-- @include all_lines
,
-- @include query_status
,
st AS (
  SELECT workspace_id, statement_id, sum(usd) AS usd, sum(dbus) AS dbus,
         max(statement_label) AS statement_label, max(executed_by) AS executed_by, min(start_time) AS start_time,
         max(task_ms) AS task_ms, max(client_application) AS client_application,
         CASE WHEN min(cost_source) = max(cost_source) THEN max(cost_source) ELSE 'mixed' END AS cost_source
  FROM in_scope
  WHERE workspace_id = :workspace_id AND resource_type = 'warehouse' AND resource_id = :warehouse_id AND child_id = :split_key AND statement_id IS NOT NULL
  GROUP BY 1, 2
),
ranked AS (
  SELECT s.*, row_number() OVER (ORDER BY s.usd DESC) AS rn
  FROM st s
)
SELECT r.statement_id AS key, r.statement_label AS label, r.usd, r.dbus, CAST(1 AS BIGINT) AS n,
       r.executed_by, CAST(r.start_time AS STRING) AS start_time, r.task_ms, r.client_application, r.cost_source,
       coalesce(qs.execution_status, 'FINISHED') AS status, qs.error_message
FROM ranked r
LEFT JOIN query_status qs ON qs.workspace_id = r.workspace_id AND qs.statement_id = r.statement_id
WHERE r.rn <= 200
UNION ALL
SELECT '__more__', concat('+ ', count(*), ' more queries'), sum(usd), sum(dbus), CAST(count(*) AS BIGINT),
       CAST(NULL AS STRING), CAST(NULL AS STRING), CAST(NULL AS BIGINT), CAST(NULL AS STRING), CAST(NULL AS STRING),
       CAST(NULL AS STRING), CAST(NULL AS STRING)
FROM ranked WHERE rn > 200 HAVING count(*) > 0
-- the capped remainder row always sorts last
ORDER BY CASE WHEN key = '__more__' THEN 1 ELSE 0 END, usd DESC
