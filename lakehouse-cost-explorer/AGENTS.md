# Agent runbook: deploy Lakehouse Cost Explorer

You are helping a user deploy this app to their Databricks workspace. Work through the phases in order. Ask the user for
each value you need, and confirm before anything that changes their workspace. Never guess ids, hosts or catalog names:
look them up with the commands below, show the user what you found, and let them choose.

The human-readable version is `README.md`; the deep reference is `docs/ADOPTING.md`. Read the relevant part of
`docs/ADOPTING.md` before answering questions about auth modes, App Spaces, cost logic or branding.

## How the deploy is put together

| Piece | Manages | File |
|---|---|---|
| Config (one file per deployment) | every setting | `app/customers/<target>.yml`, copied from `app/customers/example.yml` |
| Databricks Asset Bundle | app, hourly refresh job, `<catalog>.cost_explorer` schema, optional warehouse | `app/databricks.yml` |
| Terraform | Unity Catalog grants for the app's service principal (system tables, the catalog, the schema) | `terraform/main.tf` |
| `deploy.sh <target> <profile>` | runs it all: validate → build/stage → bundle deploy → terraform apply → refresh job → start app | repo root |

The bundle must deploy before Terraform runs, because Terraform looks up the app's service principal by app name.
`deploy.sh` already does them in that order.

## Phase 1: check the machine

Run each and report what is missing. Do not install anything without asking.

```bash
databricks --version     # Databricks CLI; tested with v1.26
terraform -version       # 1.5+
node --version           # 22+
jq --version
```

## Phase 2: connect to the workspace

1. Ask for the workspace URL. If they have a CLI profile already, list them: `databricks auth profiles`.
2. If not, have them log in (it opens a browser): `databricks auth login --host <url> --profile <name>`.
3. Confirm the identity: `databricks current-user me -p <profile>`.
4. **Admin check.** The Terraform step grants on `system.*`, which needs a **metastore admin who is also an account
   admin** (two system tables only allow account admins to grant SELECT). Ask whether the user is both. If not, plan for
   an admin to run the deploy, or at least `terraform apply` (Phase 5).

## Phase 3: gather the values

Ask for, or look up, each value. Show options; let the user pick.

| Value | How to find it |
|---|---|
| target name | short name for this deployment, e.g. their company (`acme`); becomes the file name and bundle target |
| `workspace.host` | from Phase 2 |
| `catalog` | an existing catalog they can create a schema in: `databricks catalogs list -p <profile>` |
| `sql_warehouse_id` | `databricks warehouses list -p <profile>`. Recommend a serverless 2X-Small. If they have none, offer the optional `sql_warehouses` block at the bottom of the config (the bundle creates one) |
| `workspace_ids` | which workspaces to report on. All of them: `*`. To list: run `SELECT workspace_id, workspace_name FROM system.access.workspaces_latest` on the warehouse |
| `hierarchy_levels` | the tag keys they use for cost ownership, top level first, e.g. `["cost_function","cost_service"]`. To see which keys exist: `SELECT explode(map_keys(custom_tags)) AS k, count(*) FROM system.billing.usage WHERE usage_date >= current_date() - 30 GROUP BY 1 ORDER BY 2 DESC LIMIT 30` |
| `discount_pct` | optional. Their contract discount %, used only for SKUs without a contract price in `system.billing.account_prices`. Default `0` |

For running SQL, use `databricks api post /api/2.0/sql/statements -p <profile> --json '{"warehouse_id":"<id>","statement":"<sql>","wait_timeout":"50s"}'`.

Also ask: a standalone app (the default) or a micro app in an **App Space**? For an App Space, copy
`app/customers/example-app-space.yml` instead and read the App Space section of `docs/ADOPTING.md`.

## Phase 4: write the config

1. If `app/customers/` already holds a config made for this user (anything besides the two `example*.yml` files), use it
   as `<target>.yml` and skip to step 3. Otherwise `cp app/customers/example.yml app/customers/<target>.yml`.
2. Rename the target key `example:` to `<target>:`.
3. Fill in the values from Phase 3. Replace every `REQUIRED` placeholder. Leave other settings at their defaults unless
   the user asked to change them.
4. Validate: `./deploy.sh <target> <profile> --check` (from the repo root). Fix anything it reports.
5. Show the user the final file and get a yes.

The file is git-ignored; it stays on their machine.

## Phase 5: deploy

1. If `<catalog>.cost_explorer` already exists (e.g. from an earlier manual install), adopt it first, or the deploy fails
   creating it: `cd app && databricks bundle deployment bind tables <catalog>.cost_explorer -t <target> -p <profile>`.
2. Tell the user what will happen: build, deploy the app and job, Terraform grants (shows a plan and asks for approval),
   load up to `backfill_days` (180) of history (can take up to ~30 min on a large account), start the app.
3. Run it from the repo root: `./deploy.sh <target> <profile>`. Let Terraform's own prompt confirm the grants with the
   user. Only set `AUTO_APPROVE=1` if the user explicitly says so.
4. If an admin must run Terraform instead: run `./deploy.sh` up to the Terraform step, then give the admin:
   ```bash
   cd terraform && terraform init && terraform workspace select -or-create <target>
   terraform apply -var profile=<their-profile> -var tables_schema=<catalog>.cost_explorer
   ```
   and afterwards re-run `./deploy.sh <target> <profile>` (every step is safe to repeat).

## Phase 6: verify

1. Open `<app url>/setup` (the script prints it). Every line should show ✓. (The app is started by the bundle deploy,
   before the history load; errors seen during the load are expected and go away once `deploy.sh` restarts it.)
2. The Overview should show their spend and "✓ Matches billing".
3. Confirm the refresh job is scheduled: `databricks jobs list -p <profile> --name lakehouse-cost-explorer-refresh`.

## When something fails

| Symptom | Cause and fix |
|---|---|
| validate: a variable has no value | Required setting missing in `app/customers/<target>.yml` |
| bundle deploy: schema already exists | Bind it (Phase 5, step 1) |
| Terraform: `does not have MANAGE on ...` | Not a metastore admin / account admin. Have an admin run Terraform (Phase 5, step 4) |
| Terraform: `workspace_id mismatch` | A `DATABRICKS_WORKSPACE_ID` environment variable overrides the profile: run with `env -u DATABRICKS_WORKSPACE_ID ./deploy.sh ...` |
| Terraform: app not found | The bundle deploy did not finish; re-run `./deploy.sh` |
| Refresh job run fails | Open the run (`databricks jobs list-runs --job-id <id> -p <profile>`); usually the deployer lacks SELECT on a system schema or CREATE TABLE on the schema |
| `/setup` shows ✗ | That grant is missing: re-run Terraform, or run the GRANT shown on the page |
| Overview empty | `workspace_ids` doesn't match any billed workspace, or the refresh job hasn't succeeded yet |
| App Space: bundle deploy errors updating the app | Expected for apps in a space; `deploy.sh` continues and `bundle run app` deploys the source |

## When the Overview says "Differs from billing"

The badge runs two checks, and hovering it says which failed:
- **Dollars:** the day-by-day bill (`cost_reconcile`) equals the sum of every drill-down line (`cost_lines`), to the cent.
- **Usage:** the lines' DBUs equal the raw DBUs in `system.billing.usage` (`cost_billing_check`, summed with no joins). This
  catches a price lookup that dropped or duplicated usage rows, which the dollar check alone cannot see.

All of these tables are written by the refresh job. Diagnose in this order:

1. **Stale snapshot.** The job writes the two tables a few seconds apart, and the app caches results for up to
   `cache_ttl_seconds`. Reload the app in a new tab after the latest refresh run finishes. If it now matches, stop.
2. **Is the job healthy?** `databricks jobs list-runs --job-id <id> -p <profile> --limit 5` (id from
   `databricks jobs list -p <profile> --name lakehouse-cost-explorer-refresh`). A failed run can leave one table updated
   and the other not; fix the error and run it again.
3. **Where is the difference?** Run on the app's warehouse. The stored `usd` is at list price, and the app's
   account-price totals agree exactly when these do:
   ```sql
   WITH r AS (SELECT usage_date, workspace_id, sum(usd) AS usd FROM <catalog>.<schema>.cost_reconcile GROUP BY 1, 2),
        l AS (SELECT usage_date, workspace_id, sum(usd) AS usd FROM <catalog>.<schema>.cost_lines GROUP BY 1, 2)
   SELECT usage_date, workspace_id, round(coalesce(r.usd, 0), 4) AS billed, round(coalesce(l.usd, 0), 4) AS lines,
          round(coalesce(r.usd, 0) - coalesce(l.usd, 0), 4) AS diff
   FROM r FULL JOIN l USING (usage_date, workspace_id)
   WHERE abs(coalesce(r.usd, 0) - coalesce(l.usd, 0)) > 0.01
   ORDER BY abs(coalesce(r.usd, 0) - coalesce(l.usd, 0)) DESC LIMIT 20
   ```
   - **No rows:** the tables agree; it was a stale snapshot (step 1).
   - **Only the last day or two:** billing was still landing between the two writes; the next hourly run fixes it, or
     run the job now.
   - **Older days:** a cost-logic problem. Rebuild those days with the current code
     (`databricks bundle run refresh_cost_lines -t <target> -p <profile> --params refresh_days=<days back>`) and re-check.
     If it persists, find the product: repeat the query grouped by `product` (cost_lines) against
     `SELECT usage_date, workspace_id, billing_origin_product, ...` from `system.billing.usage`, and report it.

Which workspaces you include (`workspace_ids`) never causes a mismatch: both sides use the same filter. Billing is
account-wide, so `*` covers every workspace in the account.

## Rules

- Confirm with the user before: writing their config, running `deploy.sh`, `terraform apply` or `destroy`,
  `bundle destroy`, binding a schema, or creating a warehouse.
- Never commit `app/customers/<target>.yml`, `.env` files or Terraform state.
- Don't change cost logic, SQL or app code as part of a deploy. If the user wants changes, see *Changing cost logic* in
  `docs/ADOPTING.md`.
- Removing the app: see *Update, or remove* in `README.md`. The schema is protected from `bundle destroy` on purpose; ask
  before dropping it.
