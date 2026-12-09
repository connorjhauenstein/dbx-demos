-- Setup check: can the app read system.storage.table_metrics_history?
SELECT count(*) AS n FROM (SELECT 1 FROM system.storage.table_metrics_history LIMIT 1)
