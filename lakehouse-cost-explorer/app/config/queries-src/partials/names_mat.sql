-- @param workspace_ids STRING
names AS (
  SELECT workspace_id, resource_type, resource_id, name
  FROM __MAT_SCHEMA__.cost_names
  WHERE (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
)
