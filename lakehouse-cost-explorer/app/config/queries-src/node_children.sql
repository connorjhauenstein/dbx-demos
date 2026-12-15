-- @param workspace_id STRING
-- @param resource_type STRING = job
-- @param resource_id STRING
WITH
-- @include all_lines
,
-- @include job_runs
,
kids AS (
  SELECT child_id, sum(usd) AS usd, sum(dbus) AS dbus, count(DISTINCT statement_id) AS n, min(hr) AS first_hr
  FROM in_scope
  WHERE workspace_id = :workspace_id AND resource_type = :resource_type AND resource_id = :resource_id
  GROUP BY child_id
),
ranked AS (SELECT *, row_number() OVER (ORDER BY usd DESC) AS rn FROM kids)
-- a job's children are its runs: say how each ended
SELECT k.child_id AS key, k.child_id AS label, k.usd, k.dbus, k.n, CAST(k.first_hr AS STRING) AS first_hr, j.result_state
FROM ranked k
LEFT JOIN job_runs j ON :resource_type = 'job' AND j.workspace_id = :workspace_id AND j.run_id = k.child_id
WHERE k.rn <= 200
UNION ALL
SELECT '__more__', concat('+ ', count(*), ' more'), sum(usd), sum(dbus), sum(n), CAST(NULL AS STRING), CAST(NULL AS STRING)
FROM ranked WHERE rn > 200 HAVING count(*) > 0
-- the capped remainder row always sorts last
ORDER BY CASE WHEN key = '__more__' THEN 1 ELSE 0 END, usd DESC
