-- Job run outcomes as the refresh job stored them (partials/job_runs.sql).
job_runs AS (
  SELECT workspace_id, job_id, run_id, result_state, termination_code, run_start, run_end
  FROM __MAT_SCHEMA__.cost_job_runs
  WHERE run_end >= date_sub(CAST(:date_from AS DATE), 2)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
)
