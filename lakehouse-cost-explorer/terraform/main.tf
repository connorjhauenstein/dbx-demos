# The part of the deploy the bundle cannot do: Unity Catalog grants on objects the bundle does not own (the system
# catalog, the system schemas and tables, the existing catalog the bundle's schema lives in), and turning on system
# schemas. The bundle deploys first and creates the app; this looks the app's service principal up by name.
#
# deploy.sh runs this with the values from customers/<you>.yml. To run it by hand:
#   terraform init
#   terraform apply -var profile=<cli-profile> -var tables_schema=<catalog.schema>
#
# Grants are additive (databricks_grant): they never remove privileges other principals hold.
# Whoever applies needs to be a metastore admin, and an account admin for the two table-level grants.

terraform {
  required_version = ">= 1.5"
  required_providers {
    databricks = {
      source  = "databricks/databricks"
      version = ">= 1.90"
    }
  }
}

variable "profile" {
  description = "Databricks CLI profile for the workspace the app is deployed to"
  type        = string
}

variable "tables_schema" {
  description = "<catalog>.<schema> the bundle created for the app's tables"
  type        = string
}

variable "app_name" {
  description = "Name of the deployed app"
  type        = string
  default     = "lakehouse-cost-explorer"
}

variable "principal" {
  description = "Who gets the grants. Empty = the app's service principal (auth_mode sp). In OBO mode, a group of viewers"
  type        = string
  default     = ""
}

variable "enable_system_schemas" {
  description = "Turn on the system schemas the app reads. Only needed on a metastore where they are off; destroying this turns them off again"
  type        = bool
  default     = false
}

provider "databricks" {
  profile = var.profile
}

data "databricks_app" "this" {
  name = var.app_name
}

locals {
  principal = var.principal != "" ? var.principal : data.databricks_app.this.app.service_principal_client_id
  catalog   = split(".", var.tables_schema)[0]

  # Keep in step with PROBES in app/client/src/data/setup.ts (the app's Setup check page).
  system_schemas = ["billing", "query", "lakeflow", "compute", "access", "storage"]
  # These schemas allow only USE SCHEMA (already given to all account users); an account admin grants SELECT per table.
  system_tables = ["system.data_quality_monitoring.table_results", "system.data_classification.results"]
}

resource "databricks_system_schema" "this" {
  for_each = var.enable_system_schemas ? toset(local.system_schemas) : toset([])
  schema   = each.value
}

resource "databricks_grant" "system_catalog" {
  catalog    = "system"
  principal  = local.principal
  privileges = ["USE_CATALOG"]
}

resource "databricks_grant" "system_schemas" {
  for_each   = toset(local.system_schemas)
  schema     = "system.${each.value}"
  principal  = local.principal
  privileges = ["USE_SCHEMA", "SELECT"]
  depends_on = [databricks_system_schema.this]
}

resource "databricks_grant" "system_tables" {
  for_each   = toset(local.system_tables)
  table      = each.value
  principal  = local.principal
  privileges = ["SELECT"]
}

resource "databricks_grant" "tables_catalog" {
  catalog    = local.catalog
  principal  = local.principal
  privileges = ["USE_CATALOG"]
}

# The app reads the refresh job's tables and writes its own cost_inflight table.
resource "databricks_grant" "tables_schema" {
  schema     = var.tables_schema
  principal  = local.principal
  privileges = ["USE_SCHEMA", "SELECT", "MODIFY", "CREATE_TABLE"]
}

output "granted_to" {
  value = local.principal
}

output "app_url" {
  value = data.databricks_app.this.app.url
}
