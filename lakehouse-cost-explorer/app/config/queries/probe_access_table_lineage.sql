-- GENERATED from config/queries-src/probe_access_table_lineage.sql by tools/build-queries.ts. Do not edit.
-- Setup check: can the app read system.access.table_lineage?
SELECT count(*) AS n FROM (SELECT 1 FROM system.access.table_lineage LIMIT 1)
