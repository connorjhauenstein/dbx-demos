-- The id that goes with m_resource_type (same order). Genie: the agent, else the surface (GENIE_CODE, GENIE_ONE, ...).
coalesce($1.md.job_id, $1.md.warehouse_id, $1.md.dlt_pipeline_id, $1.md.endpoint_name, $1.md.app_id, $1.md.cluster_id,
         $1.md.notebook_id, $1.md.project_id, $1.md.genie.agent_id, $1.md.genie.surface, $1.md.ai_runtime_workload_id,
         $1.md.table_id, $1.md.schema_id, $1.md.catalog_id, $1.product)
