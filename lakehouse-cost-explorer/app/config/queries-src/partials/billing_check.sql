-- @param date_from DATE
-- @param date_to DATE
-- @param workspace_ids STRING
-- Usage straight from system.billing.usage with no joins: the "matches billing" check compares the app's lines with
-- this, so a price lookup that dropped or duplicated usage rows can never pass unnoticed. Deployed apps read the
-- refresh job's copy (billing_check_mat).
billing_check AS (
  SELECT workspace_id, usage_date, sum(CAST(usage_quantity AS DOUBLE)) AS raw_dbus, count(*) AS raw_rows
  FROM system.billing.usage
  WHERE usage_date BETWEEN CAST(:date_from AS DATE) AND CAST(:date_to AS DATE)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
  GROUP BY 1, 2
)
