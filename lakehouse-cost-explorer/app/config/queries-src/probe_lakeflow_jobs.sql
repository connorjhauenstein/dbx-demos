-- Setup check: can the app read system.lakeflow.jobs?
SELECT count(*) AS n FROM (SELECT 1 FROM system.lakeflow.jobs LIMIT 1)
