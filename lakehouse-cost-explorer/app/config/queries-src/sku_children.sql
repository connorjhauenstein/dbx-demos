WITH
-- @include all_lines
SELECT coalesce(sku_name, '') AS key, coalesce(sku_name, '(no SKU)') AS label, sum(usd) AS usd, sum(dbus) AS dbus,
       count(DISTINCT concat(resource_type, ':', resource_id)) AS n
FROM in_scope
GROUP BY 1, 2
ORDER BY usd DESC
