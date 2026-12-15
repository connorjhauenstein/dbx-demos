-- @param table_owner_tag STRING
-- Table owners as the refresh job stored them (partials/owners.sql); the job applies table_owner_tag.
owners AS (
  SELECT tbl, owner, owner_source FROM __MAT_SCHEMA__.cost_owners WHERE :table_owner_tag IS NOT NULL OR :table_owner_tag IS NULL
)
