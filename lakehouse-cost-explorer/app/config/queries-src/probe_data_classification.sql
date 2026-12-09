-- Setup check: can the app read system.data_classification.results?
SELECT count(*) AS n FROM (SELECT 1 FROM system.data_classification.results LIMIT 1)
