WITH
-- @include all_lines
,
-- @include billing_check
SELECT
  (SELECT coalesce(sum(usd), 0) FROM billed) AS billed_usd,
  (SELECT coalesce(sum(usd), 0) FROM cost_lines) AS lines_usd,
  (SELECT coalesce(sum(usd), 0) FROM cost_lines WHERE line_type = 'wh_idle') AS idle_usd,
  (SELECT coalesce(sum(unpriced_dbus), 0) FROM billed) AS unpriced_dbus,
  (SELECT CAST(max(usage_end_time) AS STRING) FROM billed) AS billed_through,
  -- usage, independently: every DBU billing recorded must be in exactly one line
  (SELECT coalesce(sum(raw_dbus), 0) FROM billing_check) AS raw_dbus,
  (SELECT coalesce(sum(dbus), 0) FROM cost_lines) AS lines_dbus
