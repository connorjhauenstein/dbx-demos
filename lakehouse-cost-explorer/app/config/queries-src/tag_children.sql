WITH
-- @include all_lines
SELECT
  try_element_at(level_vals, size(from_json(:path_json, 'array<string>')) + 1) AS key,
  try_element_at(level_vals, size(from_json(:path_json, 'array<string>')) + 1) AS label,
  sum(usd) AS usd,
  sum(dbus) AS dbus,
  count(DISTINCT concat(resource_type, ':', resource_id)) AS n
FROM in_scope
WHERE size(level_vals) > size(from_json(:path_json, 'array<string>'))
GROUP BY 1, 2
ORDER BY usd DESC
