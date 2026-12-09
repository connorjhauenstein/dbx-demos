-- Setup check: can the app read system.storage.predictive_optimization_operations_history?
SELECT count(*) AS n FROM (SELECT 1 FROM system.storage.predictive_optimization_operations_history LIMIT 1)
