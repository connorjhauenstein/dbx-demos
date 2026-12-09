-- @param workspace_id STRING
-- @param resource_type STRING = job
-- @param resource_id STRING
WITH
-- @include all_lines
,
kids AS (
  SELECT child_id, sum(usd) AS usd, sum(dbus) AS dbus, count(DISTINCT statement_id) AS n, min(hr) AS first_hr
  FROM in_scope
  WHERE workspace_id = :workspace_id AND resource_type = :resource_type AND resource_id = :resource_id
  GROUP BY child_id
),
ranked AS (SELECT *, row_number() OVER (ORDER BY usd DESC) AS rn FROM kids)
SELECT child_id AS key, child_id AS label, usd, dbus, n, CAST(first_hr AS STRING) AS first_hr FROM ranked WHERE rn <= 200
UNION ALL
SELECT '__more__', concat('+ ', count(*), ' more'), sum(usd), sum(dbus), sum(n), CAST(NULL AS STRING)
FROM ranked WHERE rn > 200 HAVING count(*) > 0
-- the capped remainder row always sorts last
ORDER BY CASE WHEN key = '__more__' THEN 1 ELSE 0 END, usd DESC
