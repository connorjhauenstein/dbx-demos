-- Setup check: can the app read system.lakeflow.pipelines?
SELECT count(*) AS n FROM (SELECT 1 FROM system.lakeflow.pipelines LIMIT 1)
