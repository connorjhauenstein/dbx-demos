-- Real storage dollars per table, from the cloud bill. Empty until an AWS cost export is wired in
-- (docs/AWS_STORAGE_COSTS.md): load CUR 2.0 into a table, then replace this SELECT with one that splits each
-- bucket/prefix's S3 storage and request cost over the date range across the tables stored there, by size.
-- Columns: tbl (lower-case catalog.schema.table) and usd (the range's total). The app shows a Storage column only when
-- this returns cost.
storage_cost AS (
  SELECT CAST(NULL AS STRING) AS tbl, CAST(NULL AS DOUBLE) AS usd WHERE false
)
