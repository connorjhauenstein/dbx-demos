-- GENERATED from config/queries-src/probe_compute_warehouses.sql by tools/build-queries.ts. Do not edit.
-- Setup check: can the app read system.compute.warehouses?
SELECT count(*) AS n FROM (SELECT 1 FROM system.compute.warehouses LIMIT 1)
