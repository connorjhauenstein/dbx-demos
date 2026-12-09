WITH
-- @include all_lines
,
-- @include table_cost
,
ranked AS (
  SELECT *, query_write_usd + job_write_usd + pipeline_write_usd + po_usd + monitoring_usd + storage_usd AS total_usd,
         row_number() OVER (ORDER BY query_write_usd + job_write_usd + pipeline_write_usd + po_usd + monitoring_usd + storage_usd DESC) AS rn
  FROM table_cost
)
SELECT tbl AS key, tbl AS label, total_usd AS usd, query_write_usd, job_write_usd, pipeline_write_usd, po_usd, storage_usd, gb,
       CAST(n_writers AS BIGINT) AS n_writers, monitoring_usd
FROM ranked WHERE rn <= 200
UNION ALL
SELECT '__more__', concat('+ ', count(*), ' more tables'), sum(total_usd), sum(query_write_usd), sum(job_write_usd),
       sum(pipeline_write_usd), sum(po_usd), sum(storage_usd), sum(gb), CAST(NULL AS BIGINT), sum(monitoring_usd)
FROM ranked WHERE rn > 200 HAVING count(*) > 0
-- the capped remainder row always sorts last
ORDER BY CASE WHEN key = '__more__' THEN 1 ELSE 0 END, usd DESC
