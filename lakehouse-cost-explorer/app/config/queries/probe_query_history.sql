-- GENERATED from config/queries-src/probe_query_history.sql by tools/build-queries.ts. Do not edit.
-- Setup check: can the app read system.query.history?
SELECT count(*) AS n FROM (SELECT 1 FROM system.query.history LIMIT 1)
