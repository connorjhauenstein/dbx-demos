coalesce(
  nullif(nullif(trim($1.statement_preview), ''), '<REDACTED>'),
  concat('Query ', left($1.statement_id, 8), ' · ', coalesce($1.executed_by, '?'), ' · ', date_format($1.start_time, 'yyyy-MM-dd HH:mm:ss'))
)
