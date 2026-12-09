WITH
-- @include all_lines
,
keyed AS (
  -- :group_by = 'product' stacks by product; anything else by the first tag level (product when no levels are configured)
  SELECT usage_date, CASE WHEN :group_by = 'product' THEN product ELSE coalesce(try_element_at(level_vals, 1), product) END AS k, usd
  FROM in_scope
),
top_k AS (
  SELECT k FROM keyed GROUP BY k ORDER BY sum(usd) DESC LIMIT 6
)
SELECT CAST(kd.usage_date AS STRING) AS day, coalesce(t.k, 'Other') AS series, sum(kd.usd) AS usd
FROM keyed kd
LEFT JOIN top_k t ON t.k = kd.k
GROUP BY 1, 2
ORDER BY 1, 2
