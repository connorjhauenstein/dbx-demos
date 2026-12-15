# Real S3 cost per table (not built yet)

The app counts everything Databricks bills to keep a table: the compute that writes it (queries, jobs, pipelines),
maintenance (predictive optimization, hand-run OPTIMIZE / VACUUM) and monitoring (data quality monitoring, data
classification). **Storage is not included:** tables in your own S3 buckets are billed by AWS (storage, requests,
transfer), that bill is not in any Databricks system table, and the app shows no guessed numbers. It shows each table's
size only.

**Where it plugs in:** `app/config/queries-src/partials/storage_cost.sql` returns one row per table (`tbl`, `usd` for the
date range) and is empty today. Every table view already adds it to the table's cost, and the Tables page shows a
Storage column as soon as it returns cost. Wiring AWS in means: load the export (below), then replace that one SELECT.

## Not an option

- `system.billing.cloud_infra_cost` exists, but it covers compute only (cluster, warehouse, instance pool), not S3, and
  is empty unless enabled for the account.
- `DATABRICKS_STORAGE` rows in `system.billing.usage` are real cost, but only for Databricks-managed (default) storage,
  by catalog. They do not cover your own buckets.

## Options

| Path | How | Per-table accuracy | Effort |
|---|---|---|---|
| **A. CUR 2.0 export, loaded by a job** (recommended) | AWS Data Exports writes the bill as Parquet to S3 daily. A Unity Catalog external location reads it; a scheduled job loads new files into a Delta table | Per bucket; per prefix with S3 *split cost allocation* (storage and request costs) | Medium; the customer's AWS team turns on the export |
| **B. Query an existing export in place** | If the customer already queries CUR in Athena, federate the AWS Glue catalog into Unity Catalog and read that table, with no copy | Same as A | Small, if it exists |
| **C. Cost Explorer API** | Scheduled job calls `GetCostAndUsage` with a Unity Catalog service credential (IAM role) | Per bucket; resource-level only for the last 14 days; no prefixes | Small, but weakest |
| **D. The customer's FinOps tool** | Many (Vantage, CloudZero, ...) export to S3 or Delta Sharing | Depends on the tool | Varies |

FOCUS 1.0 is an alternative export format to CUR 2.0 (same mechanism, cloud-neutral columns).

## How it would plug in (path A)

1. **Customer, in AWS:** create a CUR 2.0 (or FOCUS) export in Data Exports with resource IDs, Parquet, daily. For prefix
   detail, turn on S3 Storage Lens (advanced tier) prefix publishing and opt into *split cost allocation data* for S3.
2. **Databricks:** a storage credential (IAM role) and external location on the export bucket. The export usually lands in
   the payer account, so the role needs cross-account read.
3. **Refresh job:** a new task that loads new export files into `<catalog.schema>.aws_cost` (one row per day, bucket,
   prefix, usage type, cost). Incremental, like `cost_lines`.
4. **Join to tables:**
   - each table's location comes from Unity Catalog (`system.information_schema.tables.storage_path`);
   - match each table to the deepest bucket/prefix that has cost;
   - split that prefix's cost across its tables by `total_bytes` (live + time-travel + vacuumable, from
     `system.storage.table_metrics_history`);
   - what is left (non-table files) shows as "Other data in bucket", so totals still match the AWS bill.
5. **App:** replace the SELECT in `partials/storage_cost.sql` with the step 4 split, reading `<catalog.schema>.aws_cost`
   for `:date_from` .. `:date_to`. Nothing else changes: the Storage column appears on its own.

To check when building: AWS's split appears to go one or two prefix levels deep, while managed tables sit deeper
(`.../__unitystorage/catalogs/<id>/tables/<id>/`), so the last step (prefix to table) may still be by bytes.

## Questions for the customer

1. Is a CUR 2.0 or FOCUS export already in S3, or queried in Athena? If so: path B, or path A without step 1.
2. Which AWS account owns the export bucket?
3. Will they turn on S3 split cost allocation? It needs Storage Lens advanced, which adds AWS cost.
