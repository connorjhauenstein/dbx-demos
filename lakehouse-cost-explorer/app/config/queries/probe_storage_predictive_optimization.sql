-- GENERATED from config/queries-src/probe_storage_predictive_optimization.sql by tools/build-queries.ts. Do not edit.
-- Setup check: can the app read system.storage.predictive_optimization_operations_history?
SELECT count(*) AS n FROM (SELECT 1 FROM system.storage.predictive_optimization_operations_history LIMIT 1)
