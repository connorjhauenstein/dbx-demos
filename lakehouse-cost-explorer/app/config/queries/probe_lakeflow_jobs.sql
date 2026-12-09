-- GENERATED from config/queries-src/probe_lakeflow_jobs.sql by tools/build-queries.ts. Do not edit.
-- Setup check: can the app read system.lakeflow.jobs?
SELECT count(*) AS n FROM (SELECT 1 FROM system.lakeflow.jobs LIMIT 1)
