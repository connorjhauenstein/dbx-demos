WITH
-- @include all_lines
,
-- @include names
,
driven AS (
  SELECT workspace_id, driving_job_id AS job_id, sum(usd) AS driven_usd
  FROM cost_lines
  WHERE line_type = 'wh_query' AND driving_job_id IS NOT NULL
  GROUP BY 1, 2
),
res AS (
  SELECT workspace_id, resource_type, resource_id, sum(usd) AS usd, sum(dbus) AS dbus, count(DISTINCT child_id) AS n
  FROM in_scope
  GROUP BY 1, 2, 3
),
ranked AS (
  SELECT r.*, coalesce(nm.name, r.resource_id) AS label, d.driven_usd,
         row_number() OVER (ORDER BY r.usd DESC) AS rn
  FROM res r
  LEFT JOIN names nm
    ON nm.workspace_id = r.workspace_id AND nm.resource_type = r.resource_type AND nm.resource_id = r.resource_id
  LEFT JOIN driven d
    ON r.resource_type = 'job' AND d.workspace_id = r.workspace_id AND d.job_id = r.resource_id
)
-- key is unique across workspaces (product-level ids such as NETWORKING exist in every workspace)
SELECT resource_type, concat(workspace_id, ':', resource_id) AS key, resource_id, workspace_id, label, usd, dbus, n, driven_usd FROM ranked WHERE rn <= 200
UNION ALL
SELECT 'more', '__more__', CAST(NULL AS STRING), CAST(NULL AS STRING), concat('+ ', count(*), ' more'), sum(usd), sum(dbus), CAST(count(*) AS BIGINT), CAST(NULL AS DOUBLE)
FROM ranked WHERE rn > 200 HAVING count(*) > 0
-- the capped remainder row always sorts last
ORDER BY CASE WHEN key = '__more__' THEN 1 ELSE 0 END, usd DESC
