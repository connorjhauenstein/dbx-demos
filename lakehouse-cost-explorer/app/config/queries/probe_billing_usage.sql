-- GENERATED from config/queries-src/probe_billing_usage.sql by tools/build-queries.ts. Do not edit.
-- Setup check: can the app read system.billing.usage?
SELECT count(*) AS n FROM (SELECT 1 FROM system.billing.usage LIMIT 1)
