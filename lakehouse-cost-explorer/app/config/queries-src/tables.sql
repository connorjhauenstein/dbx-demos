WITH
-- @include all_lines
,
-- @include table_cost
,
-- @include owners
,
ranked AS (
  SELECT *, query_write_usd + job_write_usd + pipeline_write_usd + po_usd + monitoring_usd + storage_usd AS total_usd,
         row_number() OVER (ORDER BY query_write_usd + job_write_usd + pipeline_write_usd + po_usd + monitoring_usd + storage_usd DESC) AS rn
  FROM table_cost
)
SELECT r.tbl AS key, r.tbl AS label, r.total_usd AS usd, r.query_write_usd, r.job_write_usd, r.pipeline_write_usd, r.po_usd, r.storage_usd, r.gb,
       CAST(r.n_writers AS BIGINT) AS n_writers, r.monitoring_usd, o.owner, o.owner_source
FROM ranked r LEFT JOIN owners o ON o.tbl = r.tbl WHERE r.rn <= 200
UNION ALL
SELECT '__more__', concat('+ ', count(*), ' more tables'), sum(total_usd), sum(query_write_usd), sum(job_write_usd),
       sum(pipeline_write_usd), sum(po_usd), sum(storage_usd), sum(gb), CAST(NULL AS BIGINT), sum(monitoring_usd),
       CAST(NULL AS STRING), CAST(NULL AS STRING)
FROM ranked WHERE rn > 200 HAVING count(*) > 0
-- the capped remainder row always sorts last
ORDER BY CASE WHEN key = '__more__' THEN 1 ELSE 0 END, usd DESC
