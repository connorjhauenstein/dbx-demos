-- @param levels_json STRING = []
transform(
  from_json(:levels_json, 'array<array<string>>'),
  aliases -> nullif(trim(try_element_at(
    array_sort(filter(
      map_entries(coalesce($1, CAST(map() AS MAP<STRING, STRING>))),
      e -> array_contains(aliases, lower(e.key))
    )), 1).value), '')
)
