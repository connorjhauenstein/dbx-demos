-- @param split_chain_json STRING = []
-- @param levels_json STRING = []
-- @param path_json STRING = []
coalesce(
  try_element_at(
    filter(
      transform(
        -- Skip `tag:<key>` entries for hierarchy levels the current tag path already fixes (by key or alias):
        -- inside cost_function/cost_service, a warehouse slice should split by dbt model, not repeat the breadcrumb.
        filter(from_json(:split_chain_json, 'array<string>'), c -> NOT (
          c LIKE 'tag:%' AND array_contains(
            flatten(slice(from_json(:levels_json, 'array<array<string>>'), 1, $2)),
            lower(substr(c, 5))))),
        c ->
        CASE
          WHEN c LIKE 'tag:%' THEN concat(substr(c, 5), ': ', nullif(trim(try_element_at(
            array_sort(filter(map_entries(coalesce($1.qtags, CAST(map() AS MAP<STRING, STRING>))),
              e -> lower(e.key) = lower(substr(c, 5)))), 1).value), ''))
          WHEN c = 'client_application' THEN concat('client: ', nullif(trim($1.client_application), ''))
          WHEN c = 'executed_by' THEN concat('user: ', nullif(trim($1.executed_by), ''))
        END),
      k -> k IS NOT NULL),
    1),
  '(other)')
