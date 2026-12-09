-- =============================================================================
-- 005_report_views.sql — the manager's reports (revised schema doc, section 8.4).
--
--   v_event_overview    one row per event with everything a screen needs
--   v_upcoming_events   Confirmed events in the next 30 days
--   v_completed_events  completed-events history with profit and rating
--   v_event_profit      per-event profit: revenue - vendor costs - expenses
--   v_monthly_revenue   approved payments, refunds and ticket sales per month
--   v_popular_dishes    how often each dish / live counter was served
--   v_due_reminders     reminders the app's daily job should send today
--
-- (v_event_bill and v_event_balance, the payments dashboard, are in 002.)
-- =============================================================================


-- -----------------------------------------------------------------------------
-- v_event_profit — Profit per event (rule 22):
--   revenue = approved client payments - approved refunds
--           + ticket sales (only for events that were not cancelled)
--   costs   = vendor costs on the order lines + every EXPENSE row (incl. losses)
-- -----------------------------------------------------------------------------
CREATE VIEW v_event_profit AS
SELECT e.event_id,
       e.event_name,
       e.event_type,
       e.status,
       e.start_at,
       b.paid - b.refunded                                         AS client_revenue,
       COALESCE(t.ticket_sales, 0)                                 AS ticket_sales,
       b.paid - b.refunded + COALESCE(t.ticket_sales, 0)           AS revenue,
       COALESCE(v.vendor_costs, 0)                                 AS vendor_costs,
       COALESCE(x.expenses, 0)                                     AS expenses,
       b.paid - b.refunded + COALESCE(t.ticket_sales, 0)
         - COALESCE(v.vendor_costs, 0) - COALESCE(x.expenses, 0)   AS profit
FROM event e
JOIN v_event_balance b ON b.event_id = e.event_id
LEFT JOIN (SELECT a.event_id, SUM(a.amount_paid) AS ticket_sales
           FROM attendee a JOIN event ev ON ev.event_id = a.event_id
           WHERE ev.status <> 'Cancelled'
           GROUP BY a.event_id) t ON t.event_id = e.event_id
LEFT JOIN (SELECT co.event_id, SUM(oi.vendor_cost) AS vendor_costs
           FROM order_item oi JOIN catering_order co ON co.order_id = oi.order_id
           GROUP BY co.event_id) v ON v.event_id = e.event_id
LEFT JOIN (SELECT event_id, SUM(amount) AS expenses
           FROM expense GROUP BY event_id) x ON x.event_id = e.event_id;

COMMENT ON VIEW v_event_profit IS 'Per-event profit: approved payments - refunds + ticket sales - vendor costs - expenses.';


-- -----------------------------------------------------------------------------
-- v_event_overview — one row per event joining client, venue, manager,
-- catering, bill and balance. The screens and the two lists below read it.
-- -----------------------------------------------------------------------------
CREATE VIEW v_event_overview AS
SELECT e.event_id,
       e.event_name,
       e.event_type,
       e.status,
       e.start_at,
       e.end_at,
       COALESCE(v.venue_name, e.service_address)          AS location,
       e.client_id,
       c.full_name                                        AS client_name,
       c.phone                                            AS client_phone,
       e.event_manager_id,
       em.full_name                                       AS event_manager,
       co.order_id,
       COALESCE(p.package_name, CASE WHEN co.order_id IS NOT NULL THEN 'Custom menu' END) AS menu,
       COALESCE(co.guest_count, e.max_guests)             AS guests,
       CASE WHEN co.order_id IS NOT NULL THEN co.menu_confirmed_at   IS NOT NULL END AS menu_confirmed,   -- NULL = no catering
       CASE WHEN co.order_id IS NOT NULL THEN co.guests_confirmed_at IS NOT NULL END AS guests_confirmed,
       co.prep_status,
       cm.full_name                                       AS catering_manager,
       CASE WHEN co.order_id IS NOT NULL THEN e.start_at - INTERVAL '72 hours' END AS menu_deadline,
       e.start_at - INTERVAL '5 days'                     AS guest_deadline,
       b.total,
       b.paid,
       b.refunded,
       b.balance,
       e.discount_pct,
       e.client_rating,
       e.client_feedback
FROM event e
JOIN v_event_balance    b  ON b.event_id = e.event_id
LEFT JOIN client        c  ON c.client_id = e.client_id
LEFT JOIN venue         v  ON v.venue_id = e.venue_id
LEFT JOIN staff         em ON em.staff_id = e.event_manager_id
LEFT JOIN catering_order co ON co.event_id = e.event_id
LEFT JOIN package       p  ON p.package_id = co.package_id
LEFT JOIN staff         cm ON cm.staff_id = co.catering_manager_id;

COMMENT ON VIEW v_event_overview IS 'One row per event with client, venue, manager, catering status, bill and balance.';


-- Confirmed events in the next 30 days (manager's report).
CREATE VIEW v_upcoming_events AS
SELECT *
FROM v_event_overview
WHERE status = 'Confirmed'
  AND start_at >= now()
  AND start_at <  now() + INTERVAL '30 days';

COMMENT ON VIEW v_upcoming_events IS 'Confirmed events starting in the next 30 days.';


-- Completed-events history with profit (manager's report: history and areas
-- for improvement — low ratings and losses show up here).
CREATE VIEW v_completed_events AS
SELECT o.event_id, o.event_name, o.event_type, o.start_at, o.location, o.client_name,
       o.event_manager, o.menu, o.guests, o.client_rating, o.client_feedback,
       pr.revenue, pr.vendor_costs, pr.expenses, pr.profit,
       (SELECT COALESCE(SUM(amount), 0) FROM expense x
        WHERE x.event_id = o.event_id AND x.category = 'Loss')            AS losses,
       (SELECT ROUND(AVG(rating), 1) FROM event_staff es
        WHERE es.event_id = o.event_id)                                   AS avg_staff_rating
FROM v_event_overview o
JOIN v_event_profit pr ON pr.event_id = o.event_id
WHERE o.status = 'Completed';

COMMENT ON VIEW v_completed_events IS 'Completed events with profit, losses and ratings.';


-- -----------------------------------------------------------------------------
-- v_monthly_revenue — money received per month: approved payments by the
-- month they were paid, minus approved refunds, plus ticket sales by the month
-- they were sold (events not cancelled).
-- -----------------------------------------------------------------------------
CREATE VIEW v_monthly_revenue AS
WITH money AS (
    SELECT date_trunc('month', paid_at)::DATE                        AS month,
           CASE WHEN stage <> 'Refund' THEN amount ELSE 0 END        AS payments,
           CASE WHEN stage =  'Refund' THEN amount ELSE 0 END        AS refunds,
           0::NUMERIC                                                AS tickets
    FROM payment
    WHERE status = 'Approved'
    UNION ALL
    SELECT date_trunc('month', a.registered_at)::DATE, 0, 0, a.amount_paid
    FROM attendee a
    JOIN event e ON e.event_id = a.event_id
    WHERE a.amount_paid IS NOT NULL AND e.status <> 'Cancelled'
)
SELECT month,
       SUM(payments)                                   AS payments_received,
       SUM(refunds)                                    AS refunds_paid,
       SUM(tickets)                                    AS ticket_sales,
       SUM(payments) - SUM(refunds) + SUM(tickets)     AS net_revenue
FROM money
GROUP BY month
ORDER BY month;

COMMENT ON VIEW v_monthly_revenue IS 'Approved payments, refunds and ticket sales per calendar month.';


-- -----------------------------------------------------------------------------
-- v_popular_dishes — how often each dish or live counter was actually served
-- (orders whose food reached Served), how many guests ate it, and how often
-- it is booked for upcoming events.
-- -----------------------------------------------------------------------------
CREATE VIEW v_popular_dishes AS
SELECT mi.item_id,
       mi.item_name,
       mi.category,
       COUNT(co.order_id) FILTER (WHERE co.prep_status = 'Served')                  AS times_served,
       COALESCE(SUM(co.guest_count) FILTER (WHERE co.prep_status = 'Served'), 0)    AS guests_served,
       COUNT(co.order_id) FILTER (WHERE e.status IN ('Requested', 'Confirmed'))     AS upcoming_orders,
       RANK() OVER (ORDER BY COUNT(co.order_id) FILTER (WHERE co.prep_status = 'Served') DESC,
                             COALESCE(SUM(co.guest_count) FILTER (WHERE co.prep_status = 'Served'), 0) DESC)
                                                                                    AS popularity_rank
FROM menu_item mi
LEFT JOIN order_item     oi ON oi.item_id  = mi.item_id
LEFT JOIN catering_order co ON co.order_id = oi.order_id
LEFT JOIN event          e  ON e.event_id  = co.event_id
GROUP BY mi.item_id, mi.item_name, mi.category;

COMMENT ON VIEW v_popular_dishes IS 'Times each dish was served, guests served, upcoming bookings, and rank.';


-- -----------------------------------------------------------------------------
-- v_due_reminders — what the app's daily reminder job should send today
-- (rule 23). Triggers cannot fire on time passing, so the job reads this view.
--   Menu confirmation        menu deadline (72 h before) within 3 days, not yet confirmed
--   Guest count confirmation guest deadline (5 days before) within 3 days, not yet confirmed
--   Payment due              a Sent request due within 3 days (or overdue)
--   Feedback request         completed in the last 30 days and not yet rated
-- -----------------------------------------------------------------------------
CREATE VIEW v_due_reminders AS
SELECT 'Menu confirmation'::TEXT AS reminder_type,
       e.event_id, e.event_name, c.client_id, c.full_name AS client_name, c.phone, c.email,
       e.start_at - INTERVAL '72 hours' AS due_at,
       format('Please confirm the menu for "%s" by %s.', e.event_name,
              to_char(e.start_at - INTERVAL '72 hours', 'DD Mon YYYY HH24:MI')) AS message
FROM catering_order co
JOIN event  e ON e.event_id = co.event_id
JOIN client c ON c.client_id = e.client_id
WHERE co.menu_confirmed_at IS NULL
  AND e.status IN ('Requested', 'Confirmed')
  AND e.start_at > now()
  AND e.start_at - INTERVAL '72 hours' <= now() + INTERVAL '3 days'

UNION ALL
SELECT 'Guest count confirmation',
       e.event_id, e.event_name, c.client_id, c.full_name, c.phone, c.email,
       e.start_at - INTERVAL '5 days',
       format('Please confirm the final guest count for "%s" by %s.', e.event_name,
              to_char(e.start_at - INTERVAL '5 days', 'DD Mon YYYY HH24:MI'))
FROM catering_order co
JOIN event  e ON e.event_id = co.event_id
JOIN client c ON c.client_id = e.client_id
WHERE co.guests_confirmed_at IS NULL
  AND e.status IN ('Requested', 'Confirmed')
  AND e.start_at > now()
  AND e.start_at - INTERVAL '5 days' <= now() + INTERVAL '3 days'

UNION ALL
SELECT 'Payment due',
       e.event_id, e.event_name, c.client_id, c.full_name, c.phone, c.email,
       p.due_date::TIMESTAMP,
       format('%s payment of Rs %s for "%s" is due on %s.', p.stage,
              to_char(p.amount, 'FM999,999,990'), e.event_name, to_char(p.due_date, 'DD Mon YYYY'))
FROM payment p
JOIN event  e ON e.event_id = p.event_id
JOIN client c ON c.client_id = e.client_id
WHERE p.status = 'Sent'
  AND p.stage <> 'Refund'
  AND e.status IN ('Requested', 'Confirmed')
  AND p.due_date <= CURRENT_DATE + 3

UNION ALL
SELECT 'Feedback request',
       e.event_id, e.event_name, c.client_id, c.full_name, c.phone, c.email,
       e.end_at,
       format('Thank you for choosing Takreebat Caters for "%s". Please rate our service.', e.event_name)
FROM event  e
JOIN client c ON c.client_id = e.client_id
WHERE e.status = 'Completed'
  AND e.client_rating IS NULL
  AND e.end_at >= now() - INTERVAL '30 days';

COMMENT ON VIEW v_due_reminders IS 'Menu, guest-count, payment and feedback reminders to send today.';
