-- @param date_from DATE
-- @param date_to DATE
-- @param workspace_ids STRING
-- Raw usage per workspace and day as the refresh job stored it (partials/billing_check.sql).
billing_check AS (
  SELECT workspace_id, usage_date, raw_dbus, raw_rows
  FROM __MAT_SCHEMA__.cost_billing_check
  WHERE usage_date BETWEEN CAST(:date_from AS DATE) AND CAST(:date_to AS DATE)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
)
