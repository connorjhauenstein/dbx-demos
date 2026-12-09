-- Setup check: can the app read system.query.history?
SELECT count(*) AS n FROM (SELECT 1 FROM system.query.history LIMIT 1)
