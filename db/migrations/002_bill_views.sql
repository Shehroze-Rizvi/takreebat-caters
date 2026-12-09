-- =============================================================================
-- 002_bill_views.sql — the bill and the balance of every event.
-- Source: revised schema doc, section 8.1 (pricing) and 8.2 (balance).
--
-- Nothing derived is stored: the bill is computed live from the snapshots
-- taken at booking (booking_fee, package_rate, unit_price, discount_pct) and
-- the service charges recorded on order_change. Trigger T11 (event completion)
-- and the payment procedures read these views.
--
--   food_rate     = package_rate x number of food items        (package order)
--                 = SUM(unit_price of chosen food items)        (custom order)
--   buffer        = 10 % if guest_count >= 100, else 5 %
--   billed_guests = CEILING(guest_count x (1 + buffer))
--   food_cost     = billed_guests x food_rate
--   live_counters = SUM(unit_price of chosen live counters)     (flat fees)
--   base          = booking_fee + food_cost + live_counters
--   discount      = base x discount_pct / 100
--   total         = base - discount + SUM(order_change.service_charge)
-- =============================================================================

CREATE VIEW v_event_bill AS
WITH lines AS (
    SELECT oi.order_id,
           COUNT(*)          FILTER (WHERE mi.category <> 'Live Counter') AS food_items,
           SUM(oi.unit_price) FILTER (WHERE mi.category <> 'Live Counter') AS food_unit_sum,
           SUM(oi.unit_price) FILTER (WHERE mi.category =  'Live Counter') AS live_counter_total
    FROM order_item oi
    JOIN menu_item  mi ON mi.item_id = oi.item_id
    GROUP BY oi.order_id
),
changes AS (
    SELECT order_id, SUM(service_charge) AS service_charges
    FROM order_change
    GROUP BY order_id
),
priced AS (
    SELECT e.event_id,
           e.event_type,
           e.client_id,
           e.status,
           co.order_id,
           co.package_id,
           co.guest_count,
           CASE WHEN co.order_id IS NULL     THEN NULL
                WHEN co.guest_count >= 100   THEN 10.00
                ELSE 5.00 END                                   AS buffer_pct,
           COALESCE(l.food_items, 0)                            AS food_items,
           CASE WHEN co.package_id IS NOT NULL
                THEN co.package_rate * COALESCE(l.food_items, 0)
                ELSE COALESCE(l.food_unit_sum, 0) END           AS food_rate,
           COALESCE(l.live_counter_total, 0)                    AS live_counter_total,
           COALESCE(e.booking_fee, 0)                           AS booking_fee,
           e.discount_pct,
           COALESCE(ch.service_charges, 0)                      AS service_charges
    FROM event e
    LEFT JOIN catering_order co ON co.event_id = e.event_id
    LEFT JOIN lines          l  ON l.order_id  = co.order_id
    LEFT JOIN changes        ch ON ch.order_id = co.order_id
),
guests AS (
    SELECT p.*,
           CASE WHEN p.order_id IS NULL THEN 0
                ELSE CEIL(p.guest_count * (1 + p.buffer_pct / 100))::INTEGER END AS billed_guests
    FROM priced p
),
base AS (
    SELECT g.*,
           g.billed_guests * g.food_rate                                AS food_cost,
           g.booking_fee + g.billed_guests * g.food_rate + g.live_counter_total AS base_amount
    FROM guests g
)
SELECT event_id,
       event_type,
       client_id,
       status,
       order_id,
       package_id,
       guest_count,
       buffer_pct,
       billed_guests,
       food_items,
       food_rate,
       food_cost,
       live_counter_total,
       booking_fee,
       base_amount,
       discount_pct,
       ROUND(base_amount * discount_pct / 100, 2)                                   AS discount_amount,
       service_charges,
       base_amount - ROUND(base_amount * discount_pct / 100, 2) + service_charges   AS total
FROM base;

COMMENT ON VIEW v_event_bill IS 'Full price breakdown per event (doc 8.1). Nothing here is stored.';


-- Balance = total - approved payments + approved refunds.
-- Only Approved rows count as money received.
-- "requested" = every live (non-Discarded) non-Refund request so far; used to
-- size the next payment stage.
CREATE VIEW v_event_balance AS
SELECT b.event_id,
       b.event_type,
       b.client_id,
       b.status,
       b.total,
       COALESCE(p.paid, 0)                                   AS paid,
       COALESCE(p.refunded, 0)                               AS refunded,
       COALESCE(p.requested, 0)                              AS requested,
       b.total - COALESCE(p.paid, 0) + COALESCE(p.refunded, 0) AS balance
FROM v_event_bill b
LEFT JOIN (
    SELECT event_id,
           SUM(amount) FILTER (WHERE status = 'Approved' AND stage <> 'Refund')   AS paid,
           SUM(amount) FILTER (WHERE status = 'Approved' AND stage =  'Refund')   AS refunded,
           SUM(amount) FILTER (WHERE status <> 'Discarded' AND stage <> 'Refund') AS requested
    FROM payment
    GROUP BY event_id
) p ON p.event_id = b.event_id;

COMMENT ON VIEW v_event_balance IS 'Total, approved paid, refunds and outstanding balance per event (payments dashboard).';
