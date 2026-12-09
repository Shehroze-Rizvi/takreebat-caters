// Tests db/migrations/005_report_views.sql and db/seeds/001_sample_data.sql:
// loads the sample data inside the rolled-back test transaction (proving every
// seeded booking passes the procedures and triggers), then checks the reports
// against figures worked out by hand. Run: npm run db:test
import { readFileSync } from "node:fs";

export const name = "005 report views + sample data";

const SEED = readFileSync(new URL("../seeds/001_sample_data.sql", import.meta.url), "utf8");
const ev = (n) => `(SELECT event_id FROM event WHERE event_name = '${n}')`;

export default async function reportsSuite(t) {
  const { section, good, check } = t;

  section("Sample data");
  await good("seed loads through the real procedures and triggers", SEED);
  await check("14 events: 7 completed, 1 cancelled, 4 confirmed, 2 requested", `
    (SELECT array_agg(n ORDER BY status) FROM (SELECT status, COUNT(*) n FROM event GROUP BY status) s)
      = ARRAY[1, 7, 4, 2]::bigint[]`);
  await check("every completed client event is fully paid", `
    NOT EXISTS (SELECT 1 FROM v_event_balance WHERE status = 'Completed' AND client_id IS NOT NULL AND balance <> 0)`);
  await check("3rd booking of Ali Raza got the 3 % repeat discount", `(SELECT discount_pct = 3 FROM event WHERE event_name = 'Raza Family Dholki')`);
  await check("late guest increase on the Walima produced an approved Change Advance", `
    EXISTS (SELECT 1 FROM payment WHERE event_id = ${ev("Raza-Farooq Walima")} AND stage = 'Change Advance' AND status = 'Approved')`);
  await check("cancelled engagement: half the Advance refunded", `
    (SELECT refunded * 2 = paid FROM v_event_balance WHERE event_id = ${ev("Sheikh Engagement")})`);

  section("Reports");
  await check("v_upcoming_events: the 4 confirmed events in the next 30 days", `
    (SELECT array_agg(event_name::TEXT ORDER BY start_at) FROM v_upcoming_events)
      = ARRAY['Mirza Family Dinner', 'Farooq Nikah', 'Khan-Mirza Wedding', 'Sufi Night under the Stars']`);
  await check("v_completed_events: 7 events, lowest rating 4, Aqiqa shows its 12000 loss", `
    (SELECT COUNT(*) = 7 AND MIN(client_rating) = 4 FROM v_completed_events)
    AND (SELECT losses = 12000 FROM v_completed_events WHERE event_name = 'Zaidi Aqiqa')`);
  await check("v_event_profit: festival = 220000 tickets - 40000 vendor - 290000 expenses = -110000", `
    (SELECT ticket_sales = 220000 AND vendor_costs = 40000 AND expenses = 290000 AND profit = -110000
     FROM v_event_profit WHERE event_name = 'Karachi Food Festival')`);
  await check("v_event_profit: client revenue = approved payments - refunds", `
    (SELECT SUM(client_revenue) FROM v_event_profit)
      = (SELECT SUM(CASE WHEN stage = 'Refund' THEN -amount ELSE amount END) FROM payment WHERE status = 'Approved')`);
  await check("v_monthly_revenue: 6 months of history and it adds up to all money received", `
    (SELECT COUNT(*) >= 6 FROM v_monthly_revenue)
    AND (SELECT SUM(net_revenue) FROM v_monthly_revenue) = (SELECT SUM(revenue) FROM v_event_profit)`);
  await check("v_popular_dishes: Chicken Biryani served at 5 events is number 1", `
    (SELECT item_name = 'Chicken Biryani' AND times_served = 5 FROM v_popular_dishes WHERE popularity_rank = 1)`);
  await check("v_due_reminders: menu due tomorrow, 3 payments due, 1 feedback request", `
    (SELECT array_agg(reminder_type || ': ' || event_name ORDER BY reminder_type, event_name) FROM v_due_reminders)
      = ARRAY['Feedback request: Zaidi Aqiqa',
              'Menu confirmation: Farooq Nikah',
              'Payment due: Ali-Mehwish Valima',
              'Payment due: Farooq Nikah',
              'Payment due: Mirza Family Dinner']`);
}
