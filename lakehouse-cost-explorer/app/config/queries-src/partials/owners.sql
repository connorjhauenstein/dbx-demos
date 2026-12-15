-- @param table_owner_tag STRING
-- Who owns each table's cost: the `table_owner_tag` tag on the table, else on its schema, else its Unity Catalog owner.
-- information_schema lists only what the reader may see, so deployed apps read the refresh job's copy (owners_mat).
owners AS (
  SELECT tbl,
         coalesce(max(t_tag), max(s_tag), max(uc)) AS owner,
         CASE WHEN max(t_tag) IS NOT NULL THEN 'table tag' WHEN max(s_tag) IS NOT NULL THEN 'schema tag' ELSE 'UC owner' END AS owner_source
  FROM (
    SELECT lower(concat_ws('.', catalog_name, schema_name, table_name)) AS tbl, tag_value AS t_tag, CAST(NULL AS STRING) AS s_tag, CAST(NULL AS STRING) AS uc
    FROM system.information_schema.table_tags
    WHERE :table_owner_tag <> '' AND lower(tag_name) = lower(:table_owner_tag)
    UNION ALL
    SELECT lower(concat_ws('.', m.catalog_name, m.schema_name, m.table_name)), NULL, s.tag_value, NULL
    FROM (SELECT DISTINCT catalog_name, schema_name, table_name FROM system.storage.table_metrics_history WHERE snapshot_date >= current_date() - 30) m
    JOIN system.information_schema.schema_tags s
      ON s.catalog_name = m.catalog_name AND s.schema_name = m.schema_name
    WHERE :table_owner_tag <> '' AND lower(s.tag_name) = lower(:table_owner_tag)
    UNION ALL
    SELECT lower(concat_ws('.', catalog_name, schema_name, table_name)), NULL, NULL, max_by(table_owner, snapshot_date)
    FROM system.storage.table_metrics_history WHERE snapshot_date >= current_date() - 30
    GROUP BY 1
  )
  GROUP BY tbl
)
