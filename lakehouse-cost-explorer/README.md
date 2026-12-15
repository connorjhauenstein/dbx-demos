# Lakehouse Cost Explorer

A Databricks App that answers "where did our Databricks spend go?". Start from your own tag hierarchy (for example
`cost_function → cost_service`) and drill down to jobs, pipelines, shared-warehouse query slices and single queries. It
also shows what each table costs to write, maintain and store, and an estimate of today's not-yet-billed spend.

- **Matches the bill.** Every total comes from `system.billing`, at your account's own prices, and a badge
  confirms the drill-down adds up to it.
- **Splits shared warehouses by query**, with the unused time shown as **Idle**.
- **Fast and read-only.** An hourly job writes a few small tables in a schema you choose; the app reads those. It never
  changes anything else.

> **Using an AI agent to deploy?** Point it at [`AGENTS.md`](AGENTS.md). It walks through every step below with you.

## What you need

| | |
|---|---|
| Tools on your machine | [Databricks CLI](https://docs.databricks.com/dev-tools/cli/install.html) (tested with v1.26), [Terraform](https://developer.hashicorp.com/terraform/install) 1.5+, Node.js 22+, `jq` |
| A workspace with Unity Catalog | and the system tables turned on (they are on by default in most accounts) |
| A SQL warehouse | a serverless 2X-Small is enough (or let the bundle create one) |
| An existing catalog | the bundle creates a `cost_explorer` schema in it |
| An admin, once | a **metastore admin who is also an account admin** runs the deploy (or at least its Terraform step), because it grants the app read access to system tables |

## Deploy

**1. Log in and get the code.**

```bash
databricks auth login --host https://<your-workspace>.cloud.databricks.com --profile <profile>
git clone https://github.com/connorjhauenstein/dbx-demos.git
cd dbx-demos/lakehouse-cost-explorer
```

**2. Fill in the config.** One file holds every setting.

```bash
cp app/customers/example.yml app/customers/acme.yml   # then rename the target inside from `example` to `acme`
```

If you were given a ready-made config (for example `app/customers/<your-company>.yml`), fill in that one instead.

Set the four `REQUIRED` values. Everything else has a sensible default, and the file explains each setting.

| Setting | What to put |
|---|---|
| `workspace.host` | your workspace URL |
| `catalog` | an existing catalog for the app's tables |
| `sql_warehouse_id` | the warehouse the app and the refresh job run on (`databricks warehouses list`) |
| `workspace_ids` | the workspaces to report on, comma-separated, or `*` for all of them |

Also set `hierarchy_levels` to your own tag keys. Your `customers/*.yml` file is git-ignored and stays on your machine.

**3. Deploy.**

```bash
./deploy.sh acme <profile>
```

This builds the app, deploys it with Databricks Asset Bundles, grants it access with Terraform (it shows you the plan
and asks first), loads the cost history, and starts the app. The first history load can take up to half an hour on a
large account; if you open the app before that finishes, it shows errors. Re-run it any time; every step is safe to
repeat.

**4. Check it.** Open the URL it prints, at `/setup`. Every line should show ✓. Then the Overview should show your spend
with "✓ Matches billing".

## What gets deployed where

| Tool | What it manages | File |
|---|---|---|
| Databricks Asset Bundle | the app, the hourly refresh job, the `cost_explorer` schema (and optionally the warehouse) | `app/databricks.yml` |
| Terraform | read access for the app on the system tables, and on your catalog and schema. The bundle can't grant on objects it doesn't own | `terraform/main.tf` |
| Your config | every setting, read by both | `app/customers/<you>.yml` |

## Tag your workloads

The hierarchy fills in only if jobs, pipelines and warehouses carry the tag keys you chose. To split a shared SQL
warehouse the same way, tag its **queries** with the same keys. In dbt:

```yaml
# dbt_project.yml (dbt-databricks 1.11+; the value is a JSON string)
models:
  my_project:
    marketing:
      +query_tags: '{"cost_function": "growth", "cost_service": "marketing"}'
```

dbt also tags every query with its model name, so dbt warehouses split by model even with no tags. Untagged queries fall
back to the warehouse's tags, then the client application, then the user.

## How the numbers are worked out

- **Dollars** are billed usage × your account's own price: your contract price (`system.billing.account_prices`) where
  you have one, else the promotional list price less the `discount_pct` you set.
- **Shared warehouses** are billed per hour. Each query is charged for the time it was running (Databricks' own
  per-query cost where available); the rest of the hour is **Idle**.
- **Tables** get the cost of the jobs, pipelines and queries that write them, plus optimization and monitoring. **Storage
  isn't included:** AWS bills it, not Databricks, and the app shows no guessed numbers. Table size is shown; the path to
  real S3 cost from your AWS bill is in [`docs/AWS_STORAGE_COSTS.md`](docs/AWS_STORAGE_COSTS.md).
- **Not yet billed** estimates today's work that billing hasn't caught up with. It disappears as the real cost lands.

The details are in [`docs/ADOPTING.md`](docs/ADOPTING.md).

## Update, or remove

- **Update:** `git pull`, then `./deploy.sh acme <profile>` again. If you changed `hierarchy_levels` or the cost logic,
  rebuild the stored history too (*Changing cost logic* in `docs/ADOPTING.md`).
- **Remove:** `cd terraform && terraform workspace select acme && terraform destroy -var profile=<profile> -var
  tables_schema=<catalog>.cost_explorer` revokes the grants. Then `cd ../app && databricks bundle destroy -t acme -p
  <profile>` removes the app and the job. The schema is protected from `destroy` so the history isn't lost by accident:
  drop it yourself if you no longer want it.

## Troubleshooting

| You see | Do this |
|---|---|
| `deploy.sh` says a value is still `REQUIRED` | Fill it in in `app/customers/<you>.yml`. |
| `bundle deploy` says the schema already exists | Adopt it: `cd app && databricks bundle deployment bind tables <catalog>.<schema> -t <you> -p <profile>`. |
| Terraform: `does not have MANAGE` | Run the deploy as a metastore admin who is also an account admin. |
| `/setup` shows ✗ | That grant is missing: re-run `./deploy.sh`, or run the GRANT the page shows. |
| The Overview is empty | Check `workspace_ids`, and that the refresh job's last run succeeded. |
| "Billing data through …" stops moving | The hourly refresh job is failing; check its runs. |
| The first page after a quiet spell is slow | The app sleeps when idle and wakes on the next visit. |

## Repository layout

| Path | What it is |
|---|---|
| `deploy.sh` | the one-command deploy |
| `app/` | the app (server, React client, SQL) and the bundle (`databricks.yml`) |
| `app/customers/` | deployment configs: the examples are tracked, yours stay local |
| `terraform/` | the grants the bundle can't manage |
| `docs/ADOPTING.md` | the full guide: auth modes, App Spaces, speed and cost, branding, how numbers are computed |
| `AGENTS.md` | deployment runbook for AI agents |

## Development

```bash
cd app
npm ci
npm run dev           # local server; reads system tables directly, so it is slower than the deployed app
npm run test:unit
npm run typecheck
```

SQL tests run against a real warehouse: `CE_TEST_WAREHOUSE_ID=<id> npm run test:sql`.

## License and support

Provided under the Databricks license in [`LICENSE.md`](LICENSE.md): you may use, copy, modify and distribute it solely in
connection with your use of the Databricks Services. See [`NOTICE.md`](NOTICE.md). Databricks does not offer official
support for this repository; open a GitHub issue and the team will look at it on a best-effort basis.
