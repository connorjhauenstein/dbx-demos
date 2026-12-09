CASE
  WHEN try_element_at($1.qtags, '@@dbt_model_name') IS NOT NULL OR lower($1.client_application) LIKE '%dbt%' THEN 'dbt'
  WHEN lower($1.client_application) LIKE '%dashboard%' THEN 'dashboard'
  WHEN lower($1.client_application) LIKE '%genie%' THEN 'genie'
  WHEN lower($1.client_application) LIKE '%sql editor%' THEN 'sql_editor'
  WHEN lower($1.client_application) LIKE '%notebook%' THEN 'notebook'
  WHEN $1.driving_job_id IS NOT NULL OR lower($1.client_application) LIKE '%job%' THEN 'job'
  ELSE 'other'
END
