-- GENERATED from config/queries-src/probe_billing_list_prices.sql by tools/build-queries.ts. Do not edit.
-- Setup check: can the app read system.billing.list_prices?
SELECT count(*) AS n FROM (SELECT 1 FROM system.billing.list_prices LIMIT 1)
