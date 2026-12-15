# Adopting Lakehouse Cost Explorer

Deploying this app for your organization takes about 15 minutes. Nothing here is specific to any one customer.

## How it works, in one paragraph

An hourly job reads the system tables and writes three small Delta tables (`cost_lines`, `cost_reconcile`, `cost_names`) to a
schema you choose. The app only reads those tables, so every click takes about 2 seconds. (Scanning the account-wide system
tables on each click took 13-160 seconds in testing, which is why the app doesn't.) The job and the app both run on the SQL
warehouse you provide: the project creates no compute of its own.

## 1. Prerequisites

- **Databricks CLI** v0.294 or newer (`databricks --version`), authenticated to the target workspace.
- **Unity Catalog** with these system schemas enabled: `billing`, `query`, `lakeflow`, `compute`, `access`, `storage`.
  An account admin can check with `databricks system-schemas list <metastore-id>` and enable a missing one with
  `databricks system-schemas enable <metastore-id> <schema>`.
- **A SQL warehouse** for the app and the refresh job. A serverless 2X-Small is enough. Tag it, e.g.
  `cost_service=cost-explorer`, so the app's own cost appears in the app.
- **A schema the job can write to** (`<catalog>.<schema>`, any name). The identity that deploys the bundle owns the job and
  needs `USE CATALOG`, `USE SCHEMA` and `CREATE TABLE` on it.

## 2. Decide your hierarchy

Pick the tag keys your teams already put on jobs, pipelines and warehouses, top level first (e.g. `cost_function`,
`cost_service`). Matching is case-insensitive; list alternate spellings in `tag_aliases`.

To split a shared SQL warehouse (e.g. dbt) under those same groups, give its queries **the same key names**.

dbt-databricks 1.11 or newer supports `query_tags` as a folder config in `dbt_project.yml`. The value must be a
**JSON string** (dbt-databricks 1.13 rejects a YAML mapping):

```yaml
models:
  my_project:
    marketing:
      +query_tags: '{"cost_function": "growth", "cost_service": "marketing"}'
```

- A model-level `query_tags` *replaces* the folder's instead of merging. Put shared keys in `profiles.yml` `query_tags` if you need both.
- dbt adds `@@dbt_model_name` automatically, so every warehouse is split per model even without custom tags.

Queries with no matching tag fall back level by level to the warehouse's own tags. After that they split by
client application, then by user.

## 3. Configure

1. Copy `app/customers/example.yml` to `app/customers/<you>.yml` and rename the target.
2. Fill in every `REQUIRED` value: `workspace.host`, `catalog`, `sql_warehouse_id` and `workspace_ids`. Find workspace ids
   with `SELECT workspace_id, workspace_name FROM system.access.workspaces_latest`.

This one file drives the bundle and Terraform (`deploy.sh` passes its values on), so nothing is entered twice.

| Variable | Default | Meaning |
|---|---|---|
| `workspace.host` | required | Workspace the app is deployed to |
| `catalog` | required | Existing catalog; the bundle creates `schema` in it |
| `schema` | `cost_explorer` | Schema for the app's tables (created by the bundle, protected from `bundle destroy`) |
| `sql_warehouse_id` | required | Warehouse the app queries on and the refresh job runs on. To have the bundle create one, uncomment `sql_warehouses` at the bottom of the example |
| `workspace_ids` | required | `*` or comma-separated ids |
| `hierarchy_levels` | `[]` | JSON array of tag keys, top level first |
| `tag_aliases` | `{}` | Alternate key spellings per level |
| `warehouse_split_chain` | levels, `@@dbt_model_name`, client, user | How shared warehouses split |
| `discount_pct` | `0` | Flat discount for SKUs without a contract price (see *Pricing*) |
| `table_owner_tag` | `cost_owner` | Unity Catalog tag naming a table's cost owner (on the table, else its schema); tables without it show their UC owner |
| `default_lookback_days` / `max_lookback_days` | `30` / `90` | Date range |
| `refresh_cron` | `0 5 * * * ?` | When the refresh job runs (Quartz); hourly by default |
| `backfill_days` | `180` | History the first run loads. Keep it at least twice `max_lookback_days` |
| `cache_ttl_seconds` | `3600` | Query result cache |
| `prewarm_at_minute` | `-1` | Re-warm the default views at this minute past every hour (-1 = off); see *Cost and speed* |
| `prewarm_interval_minutes` | `0` | Or re-warm every N minutes (0 = at startup only) |
| `theme` / `app_title` | `databricks` / Lakehouse Cost Explorer | Branding |

## 4. Choose how the app runs, then deploy

The app runs as a standalone app or as a micro app inside an App Space (Beta), and in either case it can query
as its own service principal (SP mode, recommended) or as each signed-in user (OBO mode):

| | Service principal (SP) mode | On-behalf-of-user (OBO) mode |
|---|---|---|
| Queries run as | The app's service principal | Each signed-in user |
| Who needs system-table access | The app's service principal (step 5a) | Every viewer (step 5b) |
| Warehouse | Declared as the app's `sql-warehouse` resource | Passed as `sql_warehouse_id`; viewers need CAN USE on it |
| Cache | Shared by all users; default views pre-warmed | Per user; no pre-warm |
| Target config | `auth_mode: sp` (default) | `auth_mode: obo`, stage with `--auth=obo` |

**App Spaces.** Set `resources.apps.app.space: <space>` and declare no `resources` (see `app/customers/example-app-space.yml`).
- **Fields:** apps in a space inherit the space's scopes and can set only `name`, `description`, `space` and `resources`.
- **Shared resources:** a space can hold them only if it has its own principal. Many existing spaces don't.
- **SP mode still works.** The app still gets its own service principal, and you can grant that principal directly: CAN USE on the warehouse and SELECT on the system schemas (step 5a). `example-app-space.yml` runs this way.
- **Updating the app:** once an app is in a space, `databricks bundle deploy` uploads the new source but reports an error updating the app resource (the bundle sends fields a space forbids changing). Then run `databricks bundle run app` to deploy the uploaded source.

**Deploy:** from the repo root, run `./deploy.sh <you> <profile>`. It runs these steps, each safe to repeat:

```bash
cd app
npm ci
npm run deploy:stage -- --mat-schema=<catalog.schema> --auth=<auth_mode>   # build the self-contained app
databricks bundle deploy -t <you> --profile <profile>                    # app, hourly refresh job, schema
(cd ../terraform && terraform apply ...)                                 # grants (step 5)
databricks bundle run refresh_cost_lines -t <you> --profile <profile>    # first run loads the history
databricks bundle run app -t <you> --profile <profile>                   # start the uploaded source
```

Why staging: Databricks Apps runs `npm install` on the uploaded source, and the full dev install (~1,400 packages) does
not finish in its install window. So the bundle deploys a staged, self-contained build in `app/.deploy/` with zero npm
dependencies. The tables schema is baked into the staged queries and the job's SQL, so the app and the job always agree
on where the tables are. The app refuses to start, with the exact restage command, if it was staged for another schema
or auth mode.

If the schema already exists (an earlier manual install), adopt it before the first deploy:
`databricks bundle deployment bind tables <catalog.schema> -t <you> --profile <profile>`.

## 5. Grant read access to system tables

`deploy.sh` does this with Terraform (`terraform/main.tf`), because the bundle can't grant on objects it doesn't own.
Whoever runs it must be a metastore admin, and an account admin for the two table-level grants below.

- **SP mode (default):** the grants go to the app's service principal, which Terraform looks up by app name.
- **OBO mode:** viewers query as themselves, so grant a group instead: `GRANT_TO=cost-viewers ./deploy.sh <you> <profile>`,
  and give that group CAN USE on the warehouse.
- **On a metastore where system schemas are off,** set `enable_system_schemas = true` (Terraform variable) to turn them on.

Terraform's grants are additive: they never remove privileges others hold. The SQL equivalent, for reference:

```sql
GRANT USE CATALOG ON CATALOG system TO `<principal>`;
GRANT USE SCHEMA, SELECT ON SCHEMA system.billing TO `<principal>`;
GRANT USE SCHEMA, SELECT ON SCHEMA system.query TO `<principal>`;
GRANT USE SCHEMA, SELECT ON SCHEMA system.lakeflow TO `<principal>`;
GRANT USE SCHEMA, SELECT ON SCHEMA system.compute TO `<principal>`;
GRANT USE SCHEMA, SELECT ON SCHEMA system.access TO `<principal>`;
GRANT USE SCHEMA, SELECT ON SCHEMA system.storage TO `<principal>`;
GRANT SELECT ON TABLE system.data_quality_monitoring.table_results TO `<principal>`;   -- these two schemas take
GRANT SELECT ON TABLE system.data_classification.results TO `<principal>`;            -- SELECT per table (account admin)
-- the schema the refresh job writes; the app reads it and writes its not-yet-billed estimate (cost_inflight) there:
GRANT USE CATALOG ON CATALOG <catalog> TO `<principal>`;
GRANT USE SCHEMA, SELECT, MODIFY, CREATE TABLE ON SCHEMA <catalog.schema> TO `<principal>`;
```

The identity that runs the refresh job (whoever deploys the bundle, or the job's `run_as`) also needs read access to the six
system schemas, plus `CREATE TABLE` on `<catalog.schema>`.

Open `/setup` in the app: every table should show ✓. In OBO mode it checks the signed-in user's own access.

**Who can see query text.** In service-principal mode the app reads `system.query.history` as its own identity, so every
viewer of the app can see the first 500 characters of the SQL and the user who ran it for every query in the configured
workspaces, whatever that viewer could see in the workspace itself. Query text can contain literals, names or other
sensitive values. If that is a problem, use OBO mode (each viewer sees only what they are allowed to read), or restrict who
has CAN USE on the app. Links to query profiles, job runs and warehouses point at the app's own workspace, so for
queries from other configured workspaces they will not open.

**Scope enforcement.** The server rejects any analytics request outside the deployed configuration: workspaces
outside `workspace_ids`, ranges longer than `max_lookback_days`, other tag levels or split chains, or arbitrary
discounts. A user can't widen what the app's identity queries by editing requests.

## 6. Make it look like yours

- **Brand overlay (no component edits).** Copy `app/client/src/theme/brands/example-acme.ts`, set your colors, font,
  title and logo, and set `theme: <name>`. Every file in `brands/` registers itself.
  - This recolors app chrome, controls, charts, badges and cost bars.
- **Your own design system.** Replace `app/client/src/components/`, `shell/` and `pages/`, and keep
  `app/client/src/data/` and `app/shared/cost/`. Every query, cost rule and piece of URL state lives there, with no
  Du Bois dependency (enforced by a unit test).

## Cost and speed

### The refresh job

`lakehouse-cost-explorer-refresh` runs on the warehouse you chose, on `refresh_cron` (default: five past every hour).

- **First run:** an empty table loads `backfill_days` of history (default 180, so the Overview's "vs prior period" has data even
  for a 90-day range). A 90-day load took about a minute on a 2X-Small in testing.
- **Later runs:** atomically replace only the last 3 days, because billing restates recent days. If the job was paused or
  failing for longer, the next run reaches back to the newest stored day, up to `backfill_days`.
- **What the tables hold:** `cost_lines` (every cost line, with per-query attributes), `cost_reconcile` (the per-day billed
  total, computed straight from billing so the "matches billing" check still compares two separately computed numbers) and
  `cost_names`. Prices are stored at list; the List/Net switch and the discount apply when reading, so changing the discount
  needs no refresh.
- **Adding a workspace to `workspace_ids` later:** the first run only backfills when the table is empty, so a newly added
  workspace gets just the last 3 days. Load its history with the same `refresh_days` run shown below (set it to `backfill_days`).
- **Failures:** a failed refresh is quiet. The only visible sign is the "Billing data through" footnote going stale. Add an
  alert, and consider running the job as a service principal so it doesn't depend on one person's credentials. In your
  `customers/<you>.yml`, under the target's `resources:`:

  ```yaml
  jobs:
    refresh_cost_lines:
      email_notifications:
        on_failure: ["finops@example.com"]
      run_as:
        service_principal_name: "<application id>"   # needs the grants in step 5 and CREATE TABLE on the schema
  ```
- **Freshness:** the Overview footnote shows "Billing data through ...", which comes from the job's last run. If it stops
  advancing, the job is failing.
- **Changing the hierarchy levels, aliases or split chain** changes what the tables contain. Redeploy, then rewrite the
  stored days: `databricks bundle run refresh_cost_lines -t <you> --profile <profile> --params refresh_days=180` (the
  scheduled runs keep replacing the last 3 days).

### What it costs

Each run keeps your warehouse busy for a minute or two, and the warehouse then waits out its auto-stop. An hourly schedule on a
2X-Small therefore keeps it mostly awake: measured from billing, about **$6-11 per day** in total (a Small roughly doubles
that). To spend less:

- Run the job less often: every 3 hours (`refresh_cron: "0 5 0/3 * * ?"`) cuts the cost by about two thirds, at the price
  of data up to 3 hours old.
- Use a dedicated serverless 2X-Small with a short auto-stop (5-10 minutes).

### Making the first visit fast

Even at ~2 s per query, a cold warehouse adds 10-15 s to the first burst of queries, and the app's cache expires. Measured on a
2X-Small: the Overview's 8 queries took **14 s** on the first burst after the warehouse woke, **5 s** once warm (2.7 s on a
Small, at about twice the cost).

So the app re-warms its own cache on a clock: `prewarm_at_minute` (0-59; -1 = off) runs the default views (Overview, Explore
root, Queries, Tables) at that minute past every hour. Set it a few minutes after the refresh job so the warehouse is already
awake and the warm-up costs no extra warehouse time, and set `cache_ttl_seconds` to 7200 so cached results outlive the gap
between warm-ups. Visitors then get those screens straight from the app's cache; only a drill into something new waits on the
warehouse (~2 s warm, up to ~15 s if it has gone to sleep).

- Pre-warming is free in service-principal mode. On-behalf-of-user mode has per-user caches and no pre-warm, so each user's
  first visit is slower.
- Apps in an app space scale to zero when idle. While stopped, the in-app timer does not run, so the first visit after idle
  restarts the app and starts with a cold cache.

## How the numbers are computed

- **Dollars** (<a id="pricing"></a>Pricing) are billed DBUs × your account's own price: the contract price from
  `system.billing.account_prices` for every SKU that has one, and for the rest the promotional list price
  (`pricing.effective_list` in `system.billing.list_prices`) less `discount_pct`. The app never shows sticker prices. SKUs
  with no price in `list_prices` are shown as "Unpriced DBU", never as $0. With contract pricing in place, leave
  `discount_pct` at 0. To see which spend has no contract price:
    ```sql
    SELECT u.sku_name, round(sum(u.usage_quantity), 1) AS dbus
    FROM system.billing.usage u
    LEFT ANTI JOIN system.billing.account_prices a              -- the same match the app uses (partials/billed.sql)
      ON a.account_id = u.account_id AND a.sku_name = u.sku_name AND a.cloud = u.cloud AND a.usage_unit = u.usage_unit
         AND u.usage_end_time > a.price_start_time AND (a.price_end_time IS NULL OR u.usage_end_time <= a.price_end_time)
    WHERE u.usage_date >= current_date() - 30
    GROUP BY 1 ORDER BY 2 DESC
    ```
    If big SKUs show up, set `discount_pct` to your flat discount for them.
- **Shared warehouses.** A warehouse bills for the whole time it is up, not just while it runs queries, so each
  warehouse-hour is split into *busy* and *idle* (`config/queries-src/partials/q_hour_weight.sql`, `wh_alloc.sql`).
  - **Busy share** = the part of the hour any query was executing (`execution_duration_ms`; queries that overlap count
    once). Only that share of the hour's bill goes to queries, split between them by compute used
    (`total_task_duration_ms`). Queries that span hours are spread across those hours in proportion to their runtime.
  - **Idle** = the rest of the hour (auto-stop wait, startup). It is an explicit **Idle** line on the warehouse, and
    a whole hour with no queries is all Idle. Serverless warehouses idle too: they bill until auto-stop fires, so a
    2-second query on a warehouse with a 60-minute auto-stop is charged for 2 seconds, not the hour.
  - Limitation: the bill's hour is assumed to be a full hour of uptime. In a partial hour (warehouse up 10 minutes) a
    query's share is understated and Idle overstated. The total is still right.
  - Per-query cost is an estimate, but the tree always sums to the bill. The ✓ Reconciled badge checks this.
- **Driven WH $** on a job is the warehouse cost of the queries that job ran (e.g. dbt). It is informational and not
  added to totals.
- **Tables.**
  - *Write cost:* via `system.access.table_lineage`. A warehouse statement's allocated cost goes to the tables it
    wrote; job and pipeline compute is split evenly across the tables each one wrote. Hand-run `OPTIMIZE`, `VACUUM`,
    `ANALYZE TABLE` and `REORG TABLE` statements leave no lineage, so the table is read from the statement text (fully
    qualified names only).
  - *Predictive optimization:* the daily PO bill, split across tables by their operation DBUs.
  - *Monitoring:* data quality monitoring and data classification bill per table, schema or catalog
    (`cost_lines.uc_object`). A schema's charge goes evenly to the tables monitored in it, a catalog's to its tables.
  - *What powers it* (in a table's panel): the tables upstream of it in lineage, up to 5 levels, each with its own cost
    and top writers. Context only: upstream cost is never added to the table's own cost, so nothing is counted twice.
  - *Storage:* not included. Cloud storage is billed by AWS, not Databricks, and the app shows no estimated dollars. The
    table's size (`active_bytes`) is shown. Real S3 cost plugs in at one place, `partials/storage_cost.sql`; the Storage
    column appears once it returns cost. See [AWS_STORAGE_COSTS.md](AWS_STORAGE_COSTS.md).
- **Freshness.** Billing lags by a few hours; the header shows "Billing data through …".
  While today's billing is still landing, panels cached a few minutes apart (summary vs. tree) can differ by a few
  dollars for today. Closed days reconcile exactly.
- **Query text** may show as `<REDACTED>` in `system.query.history`, depending on workspace settings. Those queries
  are labeled by id, user and start time instead.

## Changing cost logic

All cost semantics are SQL in `app/config/queries-src/`.

**A new Databricks product** is counted and priced as soon as it bills, but Explore shows it as one line per product
until its resource id is mapped. The Setup check page lists that spend ("Spend without a resource breakdown"). To map it,
add one line to `partials/m_resource_type.sql` and the matching id to `partials/m_resource_id.sql` (same position), a
label in `client/src/data/labels.ts`, and, if a system table names it, a source in `partials/names.sql`.

After editing:

1. `npm run queries:build` regenerates `config/queries/` (the reference queries used by tests and local development).
2. Restage and redeploy (`npm run deploy:stage -- --mat-schema=...`, `bundle deploy`, `bundle run app`). That also updates the
   refresh job's SQL.
3. Rewrite the stored tables with the `refresh_days` run shown above, so history uses the new logic.

`npm run test:sql` re-checks reconciliation against your workspace. It needs `CE_TEST_WAREHOUSE_ID` (and `CE_PROFILE` if you
don't use the default profile); `CE_TEST_MAT_SCHEMA=<scratch catalog.schema>` also runs the test that proves the stored
tables match the system-table queries. `npm run dev` runs the reference queries against the system tables directly, so
local development is slow; deployed apps never do that.
