-- Job runs that did not succeed (failed, errored, timed out or cancelled), costliest first, with their billed cost.
WITH
-- @include all_lines
,
-- @include names
,
-- @include job_runs
,
runs AS (
  SELECT l.workspace_id, l.resource_id AS job_id, l.child_id AS run_id, sum(l.usd) AS usd
  FROM in_scope l
  WHERE l.resource_type = 'job'
  GROUP BY 1, 2, 3
),
bad AS (
  SELECT r.*, j.result_state, j.termination_code, j.run_start, j.run_end
  FROM runs r
  JOIN job_runs j ON j.workspace_id = r.workspace_id AND j.run_id = r.run_id
  WHERE j.result_state IN ('FAILED', 'ERROR', 'TIMED_OUT', 'CANCELLED')
),
ranked AS (SELECT *, row_number() OVER (ORDER BY usd DESC) AS rn FROM bad)
SELECT concat(b.workspace_id, ':', b.job_id, ':', b.run_id) AS key, coalesce(nm.name, b.job_id) AS label, b.workspace_id,
       b.job_id AS resource_id, b.run_id, b.result_state, b.termination_code, CAST(b.run_start AS STRING) AS run_start,
       round((unix_seconds(b.run_end) - unix_seconds(b.run_start)) / 60, 1) AS minutes, b.usd,
       (SELECT sum(usd) FROM bad WHERE result_state <> 'CANCELLED') AS failed_usd,
       (SELECT count(*) FROM bad WHERE result_state <> 'CANCELLED') AS failed_runs,
       (SELECT sum(usd) FROM bad WHERE result_state = 'CANCELLED') AS cancelled_usd
FROM ranked b
LEFT JOIN names nm ON nm.workspace_id = b.workspace_id AND nm.resource_type = 'job' AND nm.resource_id = b.job_id
WHERE b.rn <= 50
ORDER BY b.usd DESC
