-- @param date_from DATE
-- @param date_to DATE
-- @param workspace_ids STRING
-- Usage priced three ways, split alike by the allocation:
--   usd         list (sticker) price, pricing.default
--   e_usd       effective price: list after promotions, pricing.effective_list (what attributed_cost uses)
--   c_usd       contract price for SKUs the account has one for (system.billing.account_prices), else 0;
--   c_list_usd  the effective-price cost of that same contract-priced usage, which c_usd replaces
billed_list AS (
  SELECT
    u.workspace_id,
    u.usage_date,
    date_trunc('HOUR', u.usage_start_time) AS hr,
    u.usage_end_time,
    u.billing_origin_product AS product,
    u.sku_name,
    CAST(u.usage_quantity AS DOUBLE) AS dbus,
    CASE WHEN p.sku_name IS NULL THEN 0D ELSE CAST(u.usage_quantity * p.pricing.default AS DOUBLE) END AS usd,
    CASE WHEN p.sku_name IS NULL THEN 0D ELSE CAST(u.usage_quantity * p.pricing.effective_list.default AS DOUBLE) END AS e_usd,
    CASE WHEN p.sku_name IS NULL OR a.sku_name IS NULL THEN 0D ELSE CAST(u.usage_quantity * a.pricing.default AS DOUBLE) END AS c_usd,
    CASE WHEN p.sku_name IS NULL OR a.sku_name IS NULL THEN 0D ELSE CAST(u.usage_quantity * p.pricing.effective_list.default AS DOUBLE) END AS c_list_usd,
    CASE WHEN p.sku_name IS NULL THEN CAST(u.usage_quantity AS DOUBLE) ELSE 0D END AS unpriced_dbus,
    u.usage_metadata AS md,
    coalesce(u.custom_tags, CAST(map() AS MAP<STRING, STRING>)) AS tags
  FROM system.billing.usage u
  LEFT JOIN system.billing.list_prices p
    ON  u.sku_name = p.sku_name
    AND u.cloud = p.cloud
    AND u.usage_unit = p.usage_unit
    AND u.usage_end_time > p.price_start_time
    AND (p.price_end_time IS NULL OR u.usage_end_time <= p.price_end_time)
  LEFT JOIN system.billing.account_prices a
    ON  u.account_id = a.account_id
    AND u.sku_name = a.sku_name
    AND u.cloud = a.cloud
    AND u.usage_unit = a.usage_unit
    AND u.usage_end_time > a.price_start_time
    AND (a.price_end_time IS NULL OR u.usage_end_time <= a.price_end_time)
  WHERE u.usage_date BETWEEN CAST(:date_from AS DATE) AND CAST(:date_to AS DATE)
    AND (:workspace_ids = '*' OR array_contains(split(:workspace_ids, ','), u.workspace_id))
),
-- usd on the chosen price basis (macro m_net). List: the sticker price. Discounted: the contract price where the SKU has
-- one; elsewhere the promotional (effective) price less the flat discount (discount_pct). The three columns are additive, so this stays exact after the warehouse-hour
-- split and the lines still add up to the bill.
billed AS (
  SELECT * EXCEPT (usd), {{net b}} AS usd FROM billed_list b
)
