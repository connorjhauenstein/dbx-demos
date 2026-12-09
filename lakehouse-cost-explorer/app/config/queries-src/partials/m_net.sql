-- @param basis STRING = list
-- @param discount_pct DOUBLE
CASE WHEN :basis = 'net' THEN $1.c_usd + ($1.e_usd - $1.c_list_usd) * (1 - CAST(:discount_pct AS DOUBLE) / 100) ELSE $1.usd END
