wh_hour AS (
  SELECT workspace_id, md.warehouse_id AS warehouse_id, hr, product, sku_name,
         sum(usd) AS usd, sum(e_usd) AS e_usd, sum(c_usd) AS c_usd, sum(c_list_usd) AS c_list_usd, sum(dbus) AS dbus, sum(unpriced_dbus) AS unpriced_dbus,
         -- the whole hour's bill across SKUs at the effective price (the price attributed_cost uses): shares are taken of this,
         -- then applied to each SKU row, so nothing is counted twice
         sum(sum(e_usd)) OVER (PARTITION BY workspace_id, md.warehouse_id, hr) AS hour_usd,
         max_by(tags, usage_end_time) AS wh_tags
  FROM billed_list
  WHERE md.warehouse_id IS NOT NULL
  GROUP BY workspace_id, md.warehouse_id, hr, product, sku_name
),
wh_hour_weight AS (
  -- busy = share of the hour the warehouse was executing anything; only that share of the hour's bill goes to queries.
  SELECT workspace_id, warehouse_id, hr, sum(w) AS tw, least(1D, sum(busy_ms) / 3600000D) AS busy
  FROM q_hour_weight
  GROUP BY workspace_id, warehouse_id, hr
),
-- Databricks' own per-query cost (system.billing.attributed_cost: active warehouse usage at list price), used wherever it
-- covers a warehouse-hour. It lags billing by about an hour and starts when the account got the table; hours it does not
-- cover keep the estimate below.
native_stmt AS (
  SELECT workspace_id, usage_metadata.sql.warehouse_id AS warehouse_id, usage_metadata.sql.statement_id AS statement_id,
         sum(CAST(active_usage_list_cost AS DOUBLE)) AS usd, max(end_time) AS end_time
  FROM system.billing.attributed_cost
  WHERE usage_metadata.sql.statement_id IS NOT NULL
    AND usage_date BETWEEN date_sub(CAST(:date_from AS DATE), 1) AND date_add(CAST(:date_to AS DATE), 1)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), workspace_id))
  GROUP BY 1, 2, 3
),
native_hour AS (
  -- spread over the hours the query ran in by the same weights the estimate uses; no query-history row: its end hour
  SELECT n.workspace_id, n.warehouse_id, coalesce(q.hr, date_trunc('HOUR', n.end_time)) AS hr, n.statement_id,
         n.usd * coalesce(q.w / nullif(sum(q.w) OVER (PARTITION BY n.workspace_id, n.statement_id), 0),
                          1D / count(*) OVER (PARTITION BY n.workspace_id, n.statement_id)) AS usd
  FROM native_stmt n
  LEFT JOIN q_hour_weight q ON q.workspace_id = n.workspace_id AND q.statement_id = n.statement_id
),
native_wh_hour AS (
  SELECT workspace_id, warehouse_id, hr, sum(usd) AS usd FROM native_hour GROUP BY 1, 2, 3
),
wh_share AS (
  -- Per query and hour, the share of the hour's bill it is charged: attributed hours use Databricks' cost (scaled down if it
  -- ever exceeds the bill, so lines still add up to billing); other hours charge the busy share, split by compute.
  SELECT h.workspace_id, h.warehouse_id, h.hr, h.product, h.sku_name, q.statement_id, 'estimated' AS cost_source, t.busy * q.w / t.tw AS share
  FROM wh_hour h
  JOIN wh_hour_weight t
    ON t.workspace_id = h.workspace_id AND t.warehouse_id = h.warehouse_id AND t.hr = h.hr AND t.tw > 0
  JOIN q_hour_weight q
    ON q.workspace_id = h.workspace_id AND q.warehouse_id = h.warehouse_id AND q.hr = h.hr
  -- hours Databricks attributes at $0 in total (cached or metadata-only queries) use the estimate too, as Idle does
  LEFT JOIN native_wh_hour nw
    ON nw.workspace_id = h.workspace_id AND nw.warehouse_id = h.warehouse_id AND nw.hr = h.hr AND nw.usd > 0
  WHERE nw.hr IS NULL
  UNION ALL
  SELECT h.workspace_id, h.warehouse_id, h.hr, h.product, h.sku_name, n.statement_id, 'attributed', n.usd / greatest(h.hour_usd, nw.usd)
  FROM wh_hour h
  JOIN native_wh_hour nw
    ON nw.workspace_id = h.workspace_id AND nw.warehouse_id = h.warehouse_id AND nw.hr = h.hr AND nw.usd > 0
  JOIN native_hour n
    ON n.workspace_id = h.workspace_id AND n.warehouse_id = h.warehouse_id AND n.hr = h.hr
),
wh_alloc AS (
  SELECT h.workspace_id, h.warehouse_id, h.hr, h.product, h.sku_name, h.wh_tags, s.statement_id, 'wh_query' AS line_type, s.cost_source,
         h.usd * s.share AS usd, h.e_usd * s.share AS e_usd, h.c_usd * s.share AS c_usd, h.c_list_usd * s.share AS c_list_usd,
         h.dbus * s.share AS dbus, h.unpriced_dbus * s.share AS unpriced_dbus
  FROM wh_hour h
  JOIN wh_share s
    ON s.workspace_id = h.workspace_id AND s.warehouse_id = h.warehouse_id AND s.hr = h.hr AND s.product = h.product
   AND s.sku_name <=> h.sku_name
  UNION ALL
  -- Idle = the part of the hour's bill no query was charged: the whole bill of an hour with no query work.
  SELECT workspace_id, warehouse_id, hr, product, sku_name, wh_tags, CAST(NULL AS STRING), 'wh_idle', cost_source,
         usd * idle, e_usd * idle, c_usd * idle, c_list_usd * idle, dbus * idle, unpriced_dbus * idle
  FROM (
    SELECT h.*,
           CASE WHEN nw.hr IS NOT NULL THEN 'attributed' ELSE 'estimated' END AS cost_source,
           CASE WHEN nw.hr IS NOT NULL THEN 1 - least(1D, nw.usd / greatest(h.hour_usd, 1e-12))
                ELSE 1 - CASE WHEN t.tw > 0 THEN t.busy ELSE 0D END END AS idle
    FROM wh_hour h
    LEFT JOIN wh_hour_weight t
      ON t.workspace_id = h.workspace_id AND t.warehouse_id = h.warehouse_id AND t.hr = h.hr
    LEFT JOIN native_wh_hour nw
      ON nw.workspace_id = h.workspace_id AND nw.warehouse_id = h.warehouse_id AND nw.hr = h.hr AND nw.usd > 0
  )
  WHERE idle > 0
)
