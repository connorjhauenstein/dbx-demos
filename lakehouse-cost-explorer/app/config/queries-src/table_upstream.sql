-- @param table_name STRING
-- What powers a table: the tables upstream of it in lineage (up to 5 levels) and, for each, its own cost and writers.
-- Costs are each table's own (as on the Tables page); nothing is rolled up or shared, so they are never double counted.
WITH RECURSIVE
-- @include all_lines
,
-- @include names
,
-- @include table_cost
,
edges AS (
  SELECT DISTINCT lower(source_table_full_name) AS src, lower(target_table_full_name) AS dst
  FROM system.access.table_lineage
  WHERE source_table_full_name IS NOT NULL AND target_table_full_name IS NOT NULL
    AND lower(source_table_full_name) <> lower(target_table_full_name)
    AND event_date BETWEEN CAST(:date_from AS DATE) AND CAST(:date_to AS DATE)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
),
up (tbl, feeds, depth) AS (
  SELECT src, dst, 1 FROM edges WHERE dst = lower(:table_name)
  UNION ALL
  SELECT e.src, e.dst, u.depth + 1 FROM up u JOIN edges e ON e.dst = u.tbl WHERE u.depth < 5
),
nearest AS (
  -- a table can be reached by several paths (or a cycle): keep its shortest one
  SELECT tbl, min_by(feeds, depth) AS feeds, min(depth) AS depth FROM up WHERE tbl <> lower(:table_name) GROUP BY tbl
),
writer_label AS (
  SELECT ws.tbl, ws.writer_type,
         coalesce(nm.name, concat('dbt model: ', q.dbt_model), left(q.label, 120), ws.writer_id) AS label, sum(ws.usd) AS usd
  FROM write_share ws
  LEFT JOIN names nm ON nm.workspace_id = ws.workspace_id AND nm.resource_type = ws.writer_type AND nm.resource_id = ws.writer_id
  LEFT JOIN (
    SELECT workspace_id, statement_id, max(statement_label) AS label, max(dbt_model) AS dbt_model
    FROM cost_lines WHERE line_type = 'wh_query' AND statement_id IS NOT NULL GROUP BY workspace_id, statement_id
  ) q ON ws.writer_type = 'query' AND q.workspace_id = ws.workspace_id AND q.statement_id = ws.writer_id
  WHERE ws.tbl IN (SELECT tbl FROM nearest)
  GROUP BY 1, 2, 3
),
writers AS (
  -- each table's top 5 writers by write cost
  SELECT tbl, to_json(slice(transform(array_sort(collect_list(named_struct('neg', -usd, 'type', writer_type, 'label', label, 'usd', usd))),
                                      w -> named_struct('type', w.type, 'label', w.label, 'usd', w.usd)), 1, 5)) AS writers_json
  FROM writer_label GROUP BY tbl
)
SELECT n.tbl AS key, n.tbl AS label, n.feeds, n.depth,
       coalesce(c.query_write_usd + c.job_write_usd + c.pipeline_write_usd + c.po_usd + c.monitoring_usd + c.storage_usd, 0) AS usd,
       coalesce(c.query_write_usd + c.job_write_usd + c.pipeline_write_usd, 0) AS write_usd,
       coalesce(c.po_usd, 0) AS po_usd, coalesce(c.monitoring_usd, 0) AS monitoring_usd, coalesce(c.storage_usd, 0) AS storage_usd,
       w.writers_json
FROM nearest n
LEFT JOIN table_cost c ON c.tbl = n.tbl
LEFT JOIN writers w ON w.tbl = n.tbl
ORDER BY n.depth, usd DESC
LIMIT 200
