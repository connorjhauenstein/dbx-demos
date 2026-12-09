-- @param date_from DATE
-- @param date_to DATE
-- @param workspace_ids STRING
-- The per-day billed total, written by the refresh job straight from billing (independent of cost_lines),
-- so the "matches billing" check still compares two separately computed numbers.
billed AS (
  SELECT {{net r}} AS usd, r.unpriced_dbus, r.max_end AS usage_end_time
  FROM __MAT_SCHEMA__.cost_reconcile r
  WHERE r.usage_date BETWEEN CAST(:date_from AS DATE) AND CAST(:date_to AS DATE)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), r.workspace_id))
)
