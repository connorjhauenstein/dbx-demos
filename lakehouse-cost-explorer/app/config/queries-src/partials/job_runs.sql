-- How each job run ended (system.lakeflow.job_run_timeline: one row per run, its final state). Deployed apps read the
-- refresh job's copy (job_runs_mat).
job_runs AS (
  SELECT workspace_id, CAST(job_id AS STRING) AS job_id, CAST(run_id AS STRING) AS run_id,
         max_by(result_state, period_end_time) AS result_state, max_by(termination_code, period_end_time) AS termination_code,
         min(period_start_time) AS run_start, max(period_end_time) AS run_end
  FROM system.lakeflow.job_run_timeline
  WHERE period_start_time >= date_sub(CAST(:date_from AS DATE), 2)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
  GROUP BY 1, 2, 3
)
