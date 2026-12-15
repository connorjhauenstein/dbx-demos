-- Spend that Explore can only show as one line per product, because billing records no resource id for it that the app
-- maps (partials/m_resource_type.sql). New Databricks products land here until their id is mapped.
WITH
-- @include all_lines
SELECT product AS key, product AS label, sum(usd) AS usd, (SELECT sum(usd) FROM in_scope) AS total_usd
FROM in_scope
WHERE resource_type = 'product'
GROUP BY product
HAVING sum(usd) > 0.005
ORDER BY usd DESC
