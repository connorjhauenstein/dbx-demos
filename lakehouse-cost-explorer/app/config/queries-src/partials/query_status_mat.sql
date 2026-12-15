-- @param date_from DATE
-- @param date_to DATE
-- @param workspace_ids STRING
-- Failed and canceled queries as the refresh job stored them (partials/query_status.sql).
query_status AS (
  SELECT workspace_id, usage_date, statement_id, execution_status, error_message
  FROM __MAT_SCHEMA__.cost_query_status
  WHERE usage_date BETWEEN date_sub(CAST(:date_from AS DATE), 1) AND CAST(:date_to AS DATE)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
)
