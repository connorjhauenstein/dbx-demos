-- @param resource_type STRING = warehouse
WITH
-- @include all_lines
,
-- @include names
,
res AS (
  SELECT workspace_id, resource_type, resource_id, sum(usd) AS usd, sum(dbus) AS dbus
  FROM in_scope
  WHERE resource_type = :resource_type
  GROUP BY workspace_id, resource_type, resource_id
)
SELECT concat(r.workspace_id, ':', r.resource_id) AS key,
       r.resource_id,
       r.workspace_id,
       coalesce(nm.name, r.resource_id) AS label,
       r.usd,
       r.dbus,
       r.usd / nullif((SELECT sum(usd) FROM in_scope), 0) AS share
FROM res r
LEFT JOIN names nm
  ON nm.workspace_id = r.workspace_id AND nm.resource_type = r.resource_type AND nm.resource_id = r.resource_id
ORDER BY r.usd DESC
LIMIT 10
