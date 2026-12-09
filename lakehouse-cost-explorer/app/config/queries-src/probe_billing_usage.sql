-- Setup check: can the app read system.billing.usage?
SELECT count(*) AS n FROM (SELECT 1 FROM system.billing.usage LIMIT 1)
