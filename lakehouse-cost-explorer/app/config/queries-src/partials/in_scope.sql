-- @param path_json STRING = []
-- @param product STRING
-- @param sku STRING
in_scope AS (
  SELECT *
  FROM cost_lines
  WHERE slice(level_vals, 1, size(from_json(:path_json, 'array<string>'))) = from_json(:path_json, 'array<string>')
    AND (:product = '' OR product = :product)
    AND (:sku = '' OR coalesce(sku_name, '') = :sku)
)
