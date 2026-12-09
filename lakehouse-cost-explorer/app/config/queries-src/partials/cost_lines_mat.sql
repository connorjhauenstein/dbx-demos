-- @param levels_json STRING = []
-- @param split_chain_json STRING = []
-- @param path_json STRING = []
-- Prices are stored at list with their contract-priced share; the price basis is applied here, so the List/Net switch needs no refresh.
-- Warehouse query lines are stored with two grouping keys; pick the one that matches the current tag path.
unused_params AS (SELECT :levels_json AS levels_json, :split_chain_json AS split_chain_json),
cost_lines AS (
  SELECT workspace_id, usage_date, hr, product, resource_type, resource_id,
         CASE WHEN size(from_json(:path_json, 'array<string>')) = 0 THEN child_id ELSE child_id_tagged END AS child_id,
         statement_id, driving_job_id, line_type, level_raw, level_vals,
         {{net s}} AS usd, dbus, unpriced_dbus,
         statement_label, kind, executed_by, start_time, task_ms, client_application, dbt_model, sku_name, cost_source, uc_object
  FROM __MAT_SCHEMA__.cost_lines s
  WHERE usage_date BETWEEN CAST(:date_from AS DATE) AND CAST(:date_to AS DATE)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
)
