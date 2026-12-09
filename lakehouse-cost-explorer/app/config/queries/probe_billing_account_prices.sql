-- GENERATED from config/queries-src/probe_billing_account_prices.sql by tools/build-queries.ts. Do not edit.
-- Setup check: can the app read system.billing.account_prices (contract prices for the Discounted view)?
SELECT count(*) AS n FROM (SELECT 1 FROM system.billing.account_prices LIMIT 1)
