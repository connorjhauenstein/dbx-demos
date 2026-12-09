-- Setup check: can the app read system.billing.list_prices?
SELECT count(*) AS n FROM (SELECT 1 FROM system.billing.list_prices LIMIT 1)
