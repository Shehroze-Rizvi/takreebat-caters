// Tests db/migrations/004_procedures.sql: books events through the procedures
// exactly as the website will, with dates relative to today so the 72-hour,
// 5-day and event-day rules are exercised. Run: npm run db:test
import { FIXTURES } from "./fixtures.mjs";

export const name = "004 stored procedures (booking -> payments -> changes -> cancel -> daily job)";

// Timestamp N days from today at the given hour.
const day = (n, hour = 19) => `(CURRENT_DATE + ${n} + time '${hour}:00')`;

export default async function proceduresSuite(t) {
  const { section, good, reject, check } = t;
  await t.sql(FIXTURES);
  // Repeat clients: client 3 has 2 completed events, client 4 has 4. History is
  // inserted directly with the triggers off (they would demand the full flow).
  await t.sql(`
    INSERT INTO client (client_id, full_name, phone, cnic, address) VALUES
      (3,'Repeat Client','0302','42101-1111111-3','Karachi'), (4,'Loyal Client','0303','42101-2222222-4','Karachi');
    ALTER TABLE event DISABLE TRIGGER USER;
    INSERT INTO event (event_type, client_id, venue_id, event_manager_id, event_name, start_at, end_at, max_guests, booking_fee, status)
    SELECT 'Private', c, 2, 1, 'Past event ' || c || '-' || i, DATE '2025-01-01' + (c * 10 + i) + time '19:00',
           DATE '2025-01-01' + (c * 10 + i) + time '23:00', 40, 5000, 'Completed'
    FROM (VALUES (3,1),(3,2),(4,1),(4,2),(4,3),(4,4)) v(c, i);
    ALTER TABLE event ENABLE TRIGGER USER;`);
  await t.syncSequences();

  // Look up ids by event name (CALL arguments cannot contain sub-queries).
  const id = async (sql) => Object.values((await t.sql(sql)).rows[0] ?? {})[0];
  const ev = (name) => id(`SELECT event_id FROM event WHERE event_name = '${name}'`);
  const ord = async (name) => id(`SELECT order_id FROM catering_order WHERE event_id = ${await ev(name)}`);
  const pay = async (name, stage) =>
    id(`SELECT payment_id FROM payment WHERE event_id = ${await ev(name)} AND stage = '${stage}'
        AND status <> 'Discarded' ORDER BY payment_id DESC LIMIT 1`);
  const payAndApprove = async (label, name, stage) => {
    const p = await pay(name, stage);
    await good(label, `CALL sp_submit_payment(${p}, 'Bank Transfer', 'TRX-${p}'); CALL sp_review_payment(${p}, 3, TRUE)`);
  };
  const bill = (name, expr) => `(SELECT ${expr} FROM v_event_balance WHERE event_id = (SELECT event_id FROM event WHERE event_name = '${name}'))`;

  // ---------------------------------------------------------------------------
  section("sp_create_booking: snapshots and repeat-client discount");
  await good("three bookings by new, repeat and loyal clients", `
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'New client', p_start_at => ${day(40)}, p_end_at => ${day(40, 23)}, p_client_id => 1, p_venue_id => 1, p_max_guests => 100);
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Third booking', p_start_at => ${day(41)}, p_end_at => ${day(41, 23)}, p_client_id => 3, p_venue_id => 1, p_max_guests => 100);
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Fifth booking', p_start_at => ${day(42)}, p_end_at => ${day(42, 23)}, p_client_id => 4, p_venue_id => 1, p_max_guests => 100)`);
  await check("discounts 0 % / 3 % / 10 % from completed-event count (A6)", `
    (SELECT array_agg(discount_pct ORDER BY event_name) FROM event WHERE event_name IN ('New client','Third booking','Fifth booking'))
      = ARRAY[10.00, 0.00, 3.00]::numeric[]`);
  await check("venue rental fee snapshotted as booking fee; event Requested", `
    (SELECT booking_fee = 150000 AND status = 'Requested' FROM event WHERE event_name = 'New client')`);

  // ---------------------------------------------------------------------------
  section("Scenario A through procedures: Private wedding, Silver package");
  await good("book with catering, no event manager yet", `
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Walima', p_start_at => ${day(30)}, p_end_at => ${day(31, 1)},
      p_client_id => 1, p_venue_id => 1, p_guest_count => 120, p_package_id => 1, p_item_ids => ARRAY[1,2,4,5,6,8,10])`);
  const walima = await ev("Walima");
  const walimaOrder = await ord("Walima");
  await check("package rate and dish prices snapshotted (food lines NULL, live counter 50000)", `
    (SELECT co.package_rate = 250 AND e.max_guests = 120 AND co.menu_confirmed_at IS NULL AND co.guests_confirmed_at IS NULL
       AND (SELECT bool_and((unit_price IS NULL) = (item_id <> 10)) FROM order_item WHERE order_id = co.order_id)
     FROM catering_order co JOIN event e USING (event_id) WHERE e.event_id = ${walima})`);
  await reject("Advance needs an event manager", `CALL sp_request_payment(${walima}, 'Advance')`, "sp_request_payment");
  await good("manager assigned, Advance requested", `UPDATE event SET event_manager_id = 1 WHERE event_id = ${walima};
    CALL sp_request_payment(${walima}, 'Advance')`);
  await check("Advance = 30 % of the bill, due in 3 days", `
    (SELECT p.amount = ROUND(b.total * 0.30, 2) AND p.due_date = CURRENT_DATE + 3
     FROM payment p JOIN v_event_bill b USING (event_id) WHERE p.event_id = ${walima} AND p.stage = 'Advance')`);
  await good("guests 120 -> 130 before confirmation", `CALL sp_change_guest_count(${walimaOrder}, 130)`);
  await check("no service charge before confirmation; max_guests raised; Advance re-computed", `
    (SELECT oc.service_charge = 0 FROM order_change oc WHERE oc.order_id = ${walimaOrder})
    AND (SELECT max_guests = 130 FROM event WHERE event_id = ${walima})
    AND (SELECT p.amount = ROUND(b.total * 0.30, 2) FROM payment p JOIN v_event_bill b USING (event_id)
         WHERE p.event_id = ${walima} AND p.stage = 'Advance')`);
  const adv = await pay("Walima", "Advance");
  await good("client pays the Advance", `CALL sp_submit_payment(${adv}, 'Bank Transfer', 'TRX-1')`);
  await reject("only Finance can review", `CALL sp_review_payment(${adv}, 1, TRUE)`, "sp_review_payment");
  await good("Finance approves", `CALL sp_review_payment(${adv}, 3, TRUE)`);
  await check("event Confirmed", `(SELECT status = 'Confirmed' FROM event WHERE event_id = ${walima})`);
  await reject("an approved payment cannot be reviewed again", `CALL sp_review_payment(${adv}, 3, FALSE)`, "sp_review_payment");
  await good("menu and guest count confirmed", `CALL sp_confirm_menu(${walimaOrder}); CALL sp_confirm_guests(${walimaOrder})`);
  await check("Guest Confirmation requested: Advance + it = 80 % of the bill", `${bill("Walima", "requested = ROUND(total * 0.80, 2)")}`);
  const gc = await pay("Walima", "Guest Confirmation");
  await good("cheque submitted, then bounced: Finance discards it", `CALL sp_submit_payment(${gc}, 'Bank Transfer', 'CHQ-9'); CALL sp_review_payment(${gc}, 3, FALSE)`);
  await check("the Guest Confirmation is re-issued with the same amount", `
    (SELECT COUNT(*) FILTER (WHERE status = 'Discarded') = 1 AND COUNT(*) FILTER (WHERE status = 'Sent') = 1
            AND MIN(amount) = MAX(amount)
     FROM payment WHERE event_id = ${walima} AND stage = 'Guest Confirmation')`);
  await payAndApprove("re-issued Guest Confirmation paid and approved", "Walima", "Guest Confirmation");
  await good("guests 130 -> 150 after confirmation (still before the 5-day deadline)", `CALL sp_change_guest_count(${walimaOrder}, 150)`);
  await check("15 % service charge on 20 guests x 1500 = 4500; no Change Advance (not last-minute)", `
    (SELECT service_charge = 4500 FROM order_change WHERE order_id = ${walimaOrder} AND new_guest_count = 150)
    AND NOT EXISTS (SELECT 1 FROM payment WHERE event_id = ${walima} AND stage = 'Change Advance')`);
  await reject("confirmed guest count cannot go down", `CALL sp_change_guest_count(${walimaOrder}, 140)`, "trg_guest_count_up_only");
  await good("Final requested", `CALL sp_request_payment(${walima}, 'Final')`);
  await check("all requests together equal the bill", `${bill("Walima", "requested = total")}`);
  await payAndApprove("Final paid and approved", "Walima", "Final");
  await check("balance is 0", `${bill("Walima", "balance = 0")}`);

  // ---------------------------------------------------------------------------
  section("Scenario B: late Catering Only booking (2 days ahead), custom menu");
  await reject("Catering Only needs a quoted standalone charge", `
    CALL sp_create_booking(p_event_type => 'Catering Only', p_event_name => 'No fee', p_start_at => ${day(2, 20)}, p_end_at => ${day(2, 23)},
      p_client_id => 2, p_service_address => 'House 5', p_guest_count => 40, p_item_ids => ARRAY[4,8])`, "sp_create_booking");
  await good("book Catering Only with manager: menu and guests confirmed at booking", `
    CALL sp_create_booking(p_event_type => 'Catering Only', p_event_name => 'Home Dinner', p_start_at => ${day(2, 20)}, p_end_at => ${day(2, 23)},
      p_client_id => 2, p_service_address => 'House 5, DHA', p_booking_fee => 10000, p_event_manager_id => 1,
      p_guest_count => 40, p_item_ids => ARRAY[4,8])`);
  const dinner = await ev("Home Dinner");
  const dinnerOrder = await ord("Home Dinner");
  await check("late booking: menu + guests confirmed; Advance 9552 + Guest Confirmation 15920 = exactly 80 % (not 110 %)", `
    (SELECT menu_confirmed_at IS NOT NULL AND guests_confirmed_at IS NOT NULL FROM catering_order WHERE order_id = ${dinnerOrder})
    AND (SELECT array_agg(amount ORDER BY payment_id) = ARRAY[9552.00, 15920.00]::numeric[] FROM payment WHERE event_id = ${dinner})
    AND ${bill("Home Dinner", "total = 31840 AND requested = 25472")}`);
  await good("last-minute guest increase 40 -> 50", `CALL sp_change_guest_count(${dinnerOrder}, 50)`);
  await check("Change Advance 1950 due today (30 % of the 6500 increase: 11 billed guests x 520 + 780 charge)", `
    (SELECT amount = 1950 AND due_date = CURRENT_DATE FROM payment WHERE event_id = ${dinner} AND stage = 'Change Advance')`);
  await good("last-minute menu change: add Gajar Halwa", `CALL sp_change_menu(${dinnerOrder}, '{}', ARRAY[9])`);
  await check("second Change Advance 2385 (53 billed guests x 150 x 30 %) and the change is logged", `
    (SELECT array_agg(amount ORDER BY payment_id) = ARRAY[1950.00, 2385.00]::numeric[] FROM payment WHERE event_id = ${dinner} AND stage = 'Change Advance')
    AND EXISTS (SELECT 1 FROM order_change WHERE order_id = ${dinnerOrder} AND change_type = 'Menu' AND description = 'Added: Gajar Halwa')`);
  await payAndApprove("Advance paid -> event Confirmed", "Home Dinner", "Advance");
  await payAndApprove("Guest Confirmation paid", "Home Dinner", "Guest Confirmation");
  await reject("cooking blocked while Change Advances are unpaid", `
    UPDATE catering_order SET catering_manager_id = 2 WHERE order_id = ${dinnerOrder};
    UPDATE catering_order SET prep_status = 'In Preparation' WHERE order_id = ${dinnerOrder}`, "trg_prep_gate");
  for (const p of (await t.sql(`SELECT payment_id FROM payment WHERE event_id = ${dinner} AND stage = 'Change Advance' ORDER BY 1`)).rows) {
    await good(`Change Advance ${p.payment_id} paid and approved`, `CALL sp_submit_payment(${p.payment_id}, 'Cash'); CALL sp_review_payment(${p.payment_id}, 3, TRUE)`);
  }
  await good("cooking starts", `UPDATE catering_order SET catering_manager_id = 2 WHERE order_id = ${dinnerOrder};
    UPDATE catering_order SET prep_status = 'In Preparation' WHERE order_id = ${dinnerOrder}`);
  await reject("menu cannot change once cooking has started", `CALL sp_change_menu(${dinnerOrder}, ARRAY[9])`, "trg_menu_lock");

  // ---------------------------------------------------------------------------
  section("sp_cancel_event and refunds");
  await good("Mehndi at the lawn: Advance 1500 paid", `
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Mehndi', p_start_at => ${day(20)}, p_end_at => ${day(20, 23)},
      p_client_id => 2, p_venue_id => 2, p_max_guests => 40, p_event_manager_id => 1)`);
  await payAndApprove("Advance approved", "Mehndi", "Advance");
  const mehndi = await ev("Mehndi");
  await reject("only Finance can cancel", `CALL sp_cancel_event(${mehndi}, 1)`, "sp_cancel_event");
  await reject("refund cannot exceed the 1500 received", `CALL sp_cancel_event(${mehndi}, 3, 2000)`, "sp_cancel_event");
  await good("Finance cancels with a 1000 refund", `CALL sp_cancel_event(${mehndi}, 3, 1000)`);
  await check("event Cancelled; no open requests; Refund 1000 requested", `
    (SELECT status = 'Cancelled' FROM event WHERE event_id = ${mehndi})
    AND NOT EXISTS (SELECT 1 FROM payment WHERE event_id = ${mehndi} AND stage <> 'Refund' AND status IN ('Sent','Submitted'))
    AND (SELECT amount = 1000 AND status = 'Sent' FROM payment WHERE event_id = ${mehndi} AND stage = 'Refund')`);
  await good("the venue date is free again", `
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Mehndi rebooked', p_start_at => ${day(20)}, p_end_at => ${day(20, 23)},
      p_client_id => 1, p_venue_id => 2, p_max_guests => 40)`);
  await payAndApprove("refund sent and approved by Finance", "Mehndi", "Refund");
  await check("1000 refunded", `${bill("Mehndi", "refunded = 1000 AND paid = 1500")}`);
  await reject("a cancelled event cannot be cancelled again", `CALL sp_cancel_event(${mehndi}, 3)`, "sp_cancel_event");

  // ---------------------------------------------------------------------------
  section("sp_daily_job");
  await good("set up: overdue Advance, 3 days to go (catering), 4 days to go (hall only), event today", `
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Unpaid', p_start_at => ${day(25)}, p_end_at => ${day(25, 23)},
      p_client_id => 1, p_venue_id => 2, p_max_guests => 40, p_event_manager_id => 1);
    UPDATE payment SET due_date = CURRENT_DATE - 1 WHERE event_id = (SELECT event_id FROM event WHERE event_name = 'Unpaid');
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Soon', p_start_at => ${day(33)}, p_end_at => ${day(33, 23)},
      p_client_id => 2, p_venue_id => 1, p_event_manager_id => 1, p_guest_count => 50, p_item_ids => ARRAY[4]);
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Hall only', p_start_at => ${day(34)}, p_end_at => ${day(34, 23)},
      p_client_id => 1, p_venue_id => 2, p_max_guests => 40, p_event_manager_id => 1);
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Today', p_start_at => ${day(35)}, p_end_at => ${day(35, 23)},
      p_client_id => 2, p_venue_id => 2, p_max_guests => 40, p_event_manager_id => 1)`);
  for (const name of ["Soon", "Hall only", "Today"]) await payAndApprove(`${name}: Advance approved`, name, "Advance");
  await good("time passes: the events move close to today", `
    UPDATE event SET start_at = ${day(3)}, end_at = ${day(3, 23)} WHERE event_name = 'Soon';
    UPDATE event SET start_at = ${day(4)}, end_at = ${day(4, 23)} WHERE event_name = 'Hall only';
    UPDATE event SET start_at = ${day(0, 20)}, end_at = ${day(0, 23)} WHERE event_name = 'Today'`);
  await reject("the daily job runs as Finance", `CALL sp_daily_job(1)`, "sp_daily_job");
  await good("run the daily job", `CALL sp_daily_job(3)`);
  await check("overdue Requested event cancelled and its Advance discarded", `
    (SELECT status = 'Cancelled' FROM event WHERE event_name = 'Unpaid')
    AND (SELECT p.status = 'Discarded' FROM payment p JOIN event e USING (event_id) WHERE e.event_name = 'Unpaid')`);
  await check("guest count auto-confirmed at the 5-day deadline and Guest Confirmation requested", `
    (SELECT guests_confirmed_at IS NOT NULL FROM catering_order co JOIN event e USING (event_id) WHERE e.event_name = 'Soon')
    AND ${bill("Soon", "requested = ROUND(total * 0.80, 2)")}`);
  await check("hall-only event: Guest Confirmation requested at the deadline", `${bill("Hall only", "requested = ROUND(total * 0.80, 2)")}`);
  await check("event today: Final requested, all requests equal the bill", `
    EXISTS (SELECT 1 FROM payment p JOIN event e USING (event_id) WHERE e.event_name = 'Today' AND p.stage = 'Final')
    AND ${bill("Today", "requested = total")}`);
  await check("other events untouched (Walima still Confirmed, new bookings still Requested)", `
    (SELECT status = 'Confirmed' FROM event WHERE event_name = 'Walima')
    AND (SELECT bool_and(status = 'Requested') FROM event WHERE event_name IN ('New client','Third booking','Mehndi rebooked'))`);

  // ---------------------------------------------------------------------------
  section("Public event");
  await good("Public event is created Confirmed", `
    CALL sp_create_booking(p_event_type => 'Public', p_event_name => 'Food Festival', p_start_at => ${day(50, 18)}, p_end_at => ${day(50, 23)},
      p_venue_id => 1, p_max_guests => 200, p_ticket_price => 2000, p_event_manager_id => 1)`);
  await check("Confirmed with no payment requests", `
    (SELECT status = 'Confirmed' AND discount_pct = 0 FROM event WHERE event_name = 'Food Festival')
    AND NOT EXISTS (SELECT 1 FROM payment p JOIN event e USING (event_id) WHERE e.event_name = 'Food Festival')`);
  await reject("a Public event needs an event manager", `
    CALL sp_create_booking(p_event_type => 'Public', p_event_name => 'No manager', p_start_at => ${day(51, 18)}, p_end_at => ${day(51, 23)},
      p_venue_id => 1, p_max_guests => 200, p_ticket_price => 2000)`, "chk_event_manager");
}
