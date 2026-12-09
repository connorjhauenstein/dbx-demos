-- @param workspace_ids STRING
-- GENERATED from config/queries-src/workspaces.sql by tools/build-queries.ts. Do not edit.
-- Names for the workspace picker (a few rows; read live like the lineage views).
SELECT workspace_id, workspace_name
FROM system.access.workspaces_latest
WHERE :workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id)
