-- Setup check: can the app read system.data_quality_monitoring.table_results?
SELECT count(*) AS n FROM (SELECT 1 FROM system.data_quality_monitoring.table_results LIMIT 1)
