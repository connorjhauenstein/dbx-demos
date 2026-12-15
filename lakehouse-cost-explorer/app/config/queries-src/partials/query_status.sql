-- @param date_from DATE
-- @param date_to DATE
-- @param workspace_ids STRING
-- Warehouse queries that did not finish (failed or canceled), with the start of their error. Every other query finished.
-- Only the exceptions are kept, so this stays small. Deployed apps read the refresh job's copy (query_status_mat).
query_status AS (
  -- grouped (one row per statement): also what lets the refresh job's REPLACE USING write it
  SELECT workspace_id, to_date(start_time) AS usage_date, statement_id,
         max(execution_status) AS execution_status, max(left(error_message, 300)) AS error_message
  FROM system.query.history
  WHERE start_time >= CAST(:date_from AS TIMESTAMP) - INTERVAL 1 DAY AND to_date(start_time) <= CAST(:date_to AS DATE)
    AND execution_status IN ('FAILED', 'CANCELED')
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
  GROUP BY 1, 2, 3
)
