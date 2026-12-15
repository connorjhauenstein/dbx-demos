-- Which resource a billing row is for (with m_resource_id): the first id billing records, in this order. Adding a product
-- with its own id = one line here and in m_resource_id (then rebuild the stored history). No id: one line per product.
CASE WHEN $1.md.job_id IS NOT NULL THEN 'job'
     WHEN $1.md.warehouse_id IS NOT NULL THEN 'warehouse'
     WHEN $1.md.dlt_pipeline_id IS NOT NULL THEN 'pipeline'
     WHEN $1.md.endpoint_name IS NOT NULL THEN 'endpoint'
     WHEN $1.md.app_id IS NOT NULL THEN 'app'
     WHEN $1.md.cluster_id IS NOT NULL THEN 'cluster'
     WHEN $1.md.notebook_id IS NOT NULL THEN 'notebook'
     WHEN $1.md.project_id IS NOT NULL THEN 'lakebase'
     WHEN $1.md.genie IS NOT NULL THEN 'genie'
     WHEN $1.md.ai_runtime_workload_id IS NOT NULL THEN 'ai_runtime'
     WHEN $1.md.table_id IS NOT NULL THEN 'table'
     WHEN $1.md.schema_id IS NOT NULL THEN 'schema'
     WHEN $1.md.catalog_id IS NOT NULL THEN 'catalog'
     ELSE 'product' END
