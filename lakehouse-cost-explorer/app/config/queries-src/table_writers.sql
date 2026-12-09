-- @param table_name STRING
WITH
-- @include all_lines
,
-- @include names
,
-- @include table_cost
SELECT ws.writer_type,
       coalesce(nm.name, concat('dbt model: ', q.dbt_model), left(q.label, 120), ws.writer_id) AS key,
       coalesce(nm.name, concat('dbt model: ', q.dbt_model), left(q.label, 120), ws.writer_id) AS label,
       sum(ws.usd) AS usd
FROM write_share ws
LEFT JOIN names nm ON nm.workspace_id = ws.workspace_id AND nm.resource_type = ws.writer_type AND nm.resource_id = ws.writer_id
LEFT JOIN (
  SELECT workspace_id, statement_id, max(statement_label) AS label, max(dbt_model) AS dbt_model
  FROM cost_lines WHERE line_type = 'wh_query' AND statement_id IS NOT NULL GROUP BY workspace_id, statement_id
) q ON ws.writer_type = 'query' AND q.workspace_id = ws.workspace_id AND q.statement_id = ws.writer_id
WHERE ws.tbl = lower(:table_name)
GROUP BY 1, 2, 3
ORDER BY usd DESC
LIMIT 200
