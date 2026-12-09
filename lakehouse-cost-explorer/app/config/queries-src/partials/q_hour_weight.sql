-- weighting: overlap
--
-- CONTRACT: produce CTE q_hour_weight(workspace_id, warehouse_id, statement_id, hr TIMESTAMP, w DOUBLE, busy_ms DOUBLE)
--   from wh_queries (start_time, end_time, task_ms, exec_ms). One row per query per hour it is charged to.
--   w       how the hour's query-attributable $ is split between queries: compute actually used (task_ms), spread over
--           the hours the query was executing in, in proportion to how much of its execution window fell inside each.
--           A 3-hour dbt model is charged to all three hours; a query that only waited in the queue during an hour gets
--           w = 0 there. A query with no execution window falls back to its whole start-to-end span. Zero-work queries get w = 0.
--   busy_ms how much of the hour this query keeps the warehouse busy that no earlier query already did: the part of its
--           execution window [end_time - exec_ms, end_time] inside the hour, minus overlap with queries that began
--           executing first. Σbusy_ms per warehouse-hour is the time the warehouse was executing anything, ≤ 1 hour.
--   wh_alloc charges queries hour $ × Σbusy_ms / 1 hour (split by w); the rest of the hour is Idle. A 2 s query on a
--   warehouse that stayed up for an hour is therefore charged for 2 s, not for the hour.
q_hour_weight AS (
  SELECT workspace_id, warehouse_id, statement_id, hr, w,
         CAST(greatest(0, unix_millis(ce) - unix_millis(greatest(cs, coalesce(prev_end, cs)))) AS DOUBLE) AS busy_ms
  FROM (
    SELECT *, max(ce) OVER (PARTITION BY workspace_id, warehouse_id, hr ORDER BY cs, statement_id
                            ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS prev_end
    FROM (
      -- cs/ce: the part of the execution window inside this hour (zero-length when the query only waited in it)
      SELECT workspace_id, warehouse_id, statement_id, hr, cs, ce,
             CAST(task_ms AS DOUBLE) * CASE
               WHEN exec_len > 0 THEN (unix_millis(ce) - unix_millis(cs)) / exec_len
               ELSE (unix_millis(least(end_time, hr + INTERVAL 1 HOUR)) - unix_millis(greatest(start_time, hr)))
                    / greatest(unix_millis(end_time) - unix_millis(start_time), 1)
             END AS w
      FROM (
        SELECT workspace_id, warehouse_id, statement_id, hr, task_ms, start_time, end_time,
               unix_millis(end_time) - unix_millis(xs) AS exec_len,
               least(greatest(xs, hr), hr + INTERVAL 1 HOUR) AS cs,
               greatest(least(end_time, hr + INTERVAL 1 HOUR), least(greatest(xs, hr), hr + INTERVAL 1 HOUR)) AS ce
        FROM (
          SELECT workspace_id, warehouse_id, statement_id, hr, task_ms, start_time, end_time,
                 greatest(timestamp_millis(unix_millis(end_time) - exec_ms), start_time) AS xs
          FROM wh_queries
          LATERAL VIEW explode(sequence(date_trunc('HOUR', start_time), date_trunc('HOUR', end_time), INTERVAL 1 HOUR)) h AS hr
        )
      )
    )
  )
)
