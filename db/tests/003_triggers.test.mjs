// Tests db/migrations/002_bill_views.sql and 003_triggers.sql by walking the
// three booking scenarios of the revised schema doc (section 10) and trying to
// break every trigger T1–T13 along the way. Run: npm run db:test
export const name = "002 bill views + 003 triggers T1–T13 (doc scenarios A, B, C)";

const FIXTURES = `
INSERT INTO staff (staff_id, full_name, phone, role, email, password_hash, is_active) VALUES
  (1,'Ayesha (Event Manager)','0300','Event Manager','em@t.pk','x',TRUE),
  (2,'Bilal (Catering Manager)','0301','Catering Manager','cm@t.pk','x',TRUE),
  (3,'Sana (Finance)','0302','Finance','fin@t.pk','x',TRUE),
  (4,'Admin','0303','Admin','admin@t.pk','x',TRUE),
  (6,'Former Event Manager','0305','Event Manager','old@t.pk','x',FALSE);
INSERT INTO staff (staff_id, full_name, phone, role) VALUES (5,'Waiter','0304','Operations');
INSERT INTO client (client_id, full_name, phone, cnic, address) VALUES
  (1,'Ali Khan','0300','42101-1234567-1','Karachi'), (2,'Sara Ahmed','0301','42101-7654321-2','Karachi');
INSERT INTO venue (venue_id, venue_name, address, city, capacity, rental_fee) VALUES
  (1,'Grand Hall','Shahrah-e-Faisal','Karachi',300,150000), (2,'Garden Lawn','Clifton','Karachi',50,5000);
INSERT INTO vendor (vendor_id, vendor_name, phone, speciality) VALUES (1,'BBQ Bros','0311','BBQ counter');
INSERT INTO package (package_id, package_name, starter_count, main_count, dessert_count, live_counter_count, price_per_item)
  VALUES (1,'Silver',2,3,1,1,250);
INSERT INTO menu_item (item_id, item_name, category, price_per_head, flat_fee) VALUES
  (1,'Chicken Corn Soup','Starter',150,NULL), (2,'Seekh Kebab','Starter',200,NULL), (3,'Dahi Baray','Starter',120,NULL),
  (4,'Chicken Karahi','Main',400,NULL), (5,'Mutton Biryani','Main',450,NULL), (6,'Chicken Qorma','Main',380,NULL),
  (7,'Mutton Karahi','Main',500,NULL), (8,'Kheer','Dessert',120,NULL), (9,'Gajar Halwa','Dessert',150,NULL),
  (10,'BBQ Live Counter','Live Counter',NULL,50000), (11,'Pasta Station','Live Counter',NULL,30000);
`;

const pay = (id, status) =>
  status === "Submitted"
    ? `UPDATE payment SET status='Submitted', method='Bank Transfer', paid_at=now() WHERE payment_id=${id};`
    : `UPDATE payment SET status='${status}', reviewed_by=3, reviewed_at=now() WHERE payment_id=${id};`;

export default async function triggersSuite(t) {
  const { section, good, reject, check } = t;
  await t.sql(FIXTURES);
  await t.syncSequences();

  // ---------------------------------------------------------------------------
  section("Scenario A: Private wedding, Silver package, 120 -> 140 guests");
  await good("client books: event Requested, order with 2 starters, 2 mains, 1 dessert, BBQ counter by vendor", `
    INSERT INTO event (event_id, event_type, client_id, venue_id, event_name, start_at, end_at, max_guests, booking_fee)
      VALUES (10,'Private',1,1,'Ali & Sara Walima','2027-03-10 19:00','2027-03-11 01:00',150,150000);
    INSERT INTO catering_order (order_id, event_id, package_id, package_rate, guest_count) VALUES (10,10,1,250,120);
    INSERT INTO order_item (order_id, item_id, unit_price, vendor_id, vendor_cost) VALUES
      (10,1,NULL,NULL,NULL),(10,2,NULL,NULL,NULL),(10,4,NULL,NULL,NULL),(10,5,NULL,NULL,NULL),(10,8,NULL,NULL,NULL),
      (10,10,50000,1,30000);`);
  await reject("T1 event manager must have role Event Manager", `UPDATE event SET event_manager_id=2 WHERE event_id=10`, "trg_staff_role");
  await reject("T1 inactive staff cannot be assigned", `UPDATE event SET event_manager_id=6 WHERE event_id=10`, "trg_staff_role");
  await good("T1 assign the active Event Manager", `UPDATE event SET event_manager_id=1 WHERE event_id=10`);
  await reject("T7 max_guests above venue capacity", `UPDATE event SET max_guests=400 WHERE event_id=10`, "trg_capacity");
  await reject("T7 guest_count above max_guests", `UPDATE catering_order SET guest_count=200 WHERE order_id=10`, "trg_capacity");
  await reject("T9 a 3rd starter exceeds Silver", `INSERT INTO order_item (order_id, item_id) VALUES (10,3)`, "trg_package_counts");
  await reject("T10 package dish with its own price", `UPDATE order_item SET unit_price=400 WHERE order_id=10 AND item_id=4`, "trg_unit_price_rule");
  await reject("T10 live counter without its flat fee", `UPDATE order_item SET unit_price=NULL WHERE order_id=10 AND item_id=10`, "trg_unit_price_rule");
  await reject("T9 menu cannot be confirmed with 2 of 3 mains", `UPDATE catering_order SET menu_confirmed_at=now() WHERE order_id=10`, "trg_package_counts");
  await good("T9 add the 3rd main and confirm the menu", `INSERT INTO order_item (order_id, item_id) VALUES (10,6);
    UPDATE catering_order SET menu_confirmed_at=now() WHERE order_id=10`);
  await good("T9 swap a dish after confirmation (checked at commit)", `DELETE FROM order_item WHERE order_id=10 AND item_id=6;
    INSERT INTO order_item (order_id, item_id) VALUES (10,7)`);
  await reject("T9 removing a dish from a confirmed menu", `DELETE FROM order_item WHERE order_id=10 AND item_id=7`, "trg_package_counts");
  await reject("T11 client event cannot be Confirmed before the Advance is paid", `UPDATE event SET status='Confirmed' WHERE event_id=10`, "trg_event_completion");

  await good("Advance (30 % of the bill) requested", `INSERT INTO payment (payment_id, event_id, stage, amount, due_date)
    SELECT 100, 10, 'Advance', ROUND(total * 0.30, 2), '2027-01-15' FROM v_event_bill WHERE event_id=10`);
  await reject("T5 Sent cannot jump to Approved", `UPDATE payment SET status='Approved', method='Cash', paid_at=now(), reviewed_by=3, reviewed_at=now() WHERE payment_id=100`, "trg_payment_immutable");
  await good("client submits the Advance", pay(100, "Submitted"));
  await reject("T1 only Finance can approve", `UPDATE payment SET status='Approved', reviewed_by=1, reviewed_at=now() WHERE payment_id=100`, "trg_staff_role");
  await good("Finance approves the Advance", pay(100, "Approved"));
  await check("T2 approved Advance confirmed the event", `(SELECT status FROM event WHERE event_id=10) = 'Confirmed'`);
  await reject("T5 approved payment cannot be edited", `UPDATE payment SET amount=1 WHERE payment_id=100`, "trg_payment_immutable");
  await reject("T5 approved payment cannot be deleted", `DELETE FROM payment WHERE payment_id=100`, "trg_payment_immutable");

  await good("guest count confirmed; Guest Confirmation (to 80 %) requested", `UPDATE catering_order SET guests_confirmed_at=now() WHERE order_id=10;
    INSERT INTO payment (payment_id, event_id, stage, amount, due_date)
    SELECT 101, 10, 'Guest Confirmation', ROUND(total * 0.80, 2) - requested, '2027-03-05' FROM v_event_balance WHERE event_id=10`);
  await check("Advance + Guest Confirmation add up to exactly 80 % of the bill", `(SELECT requested = ROUND(total * 0.80, 2) FROM v_event_balance WHERE event_id=10)`);
  await reject("T6 confirmed guest count cannot drop", `UPDATE catering_order SET guest_count=110 WHERE order_id=10`, "trg_guest_count_up_only");
  await reject("T1 catering manager must have role Catering Manager", `UPDATE catering_order SET catering_manager_id=1 WHERE order_id=10`, "trg_staff_role");
  await good("T1 assign the Catering Manager", `UPDATE catering_order SET catering_manager_id=2 WHERE order_id=10`);
  await reject("T3 no cooking while the Guest Confirmation payment is unpaid", `UPDATE catering_order SET prep_status='In Preparation' WHERE order_id=10`, "trg_prep_gate");
  await good("Guest Confirmation paid and approved", pay(101, "Submitted") + pay(101, "Approved"));
  await good("guests raised 120 -> 140 with 15 % service charge on 20 guests", `
    INSERT INTO order_change (order_id, change_type, old_guest_count, new_guest_count, service_charge)
      VALUES (10,'Guest Count',120,140, 0.15 * 20 * 1500);
    UPDATE catering_order SET guest_count=140 WHERE order_id=10`);
  await check("bill: 154 billed guests (140 + 10 %) x 1500 + 50000 counter + 150000 venue + 4500 charge = 435500",
    `(SELECT billed_guests = 154 AND food_rate = 1500 AND total = 435500 FROM v_event_bill WHERE event_id=10)`);
  await good("T3 cooking starts: event Confirmed, menu + guests confirmed, payments approved", `UPDATE catering_order SET prep_status='In Preparation' WHERE order_id=10`);
  await reject("T4 menu locked: no new dish", `INSERT INTO order_item (order_id, item_id) VALUES (10,3)`, "trg_menu_lock");
  await reject("T4 menu locked: no dish removed", `DELETE FROM order_item WHERE order_id=10 AND item_id=1`, "trg_menu_lock");
  await reject("T4 package locked", `UPDATE catering_order SET package_rate=300 WHERE order_id=10`, "trg_menu_lock");
  await good("T4 the vendor can still be rated", `UPDATE order_item SET vendor_rating=5 WHERE order_id=10 AND item_id=10`);
  await reject("T3 preparation cannot go backwards", `UPDATE catering_order SET prep_status='Not Started' WHERE order_id=10`, "trg_prep_gate");
  await good("T3 food served", `UPDATE catering_order SET prep_status='Served' WHERE order_id=10`);
  await reject("T11 cannot be Completed before the event has ended", `UPDATE event SET status='Completed' WHERE event_id=10`, "trg_event_completion");
  await good("T8 guest-list entry for a Private event", `INSERT INTO attendee (event_id, full_name) VALUES (10,'Uncle Javed')`);
  await reject("T8 Private events do not sell tickets", `INSERT INTO attendee (event_id, full_name, ticket_no, amount_paid) VALUES (10,'X','T-9',100)`, "trg_attendee_rules");

  // ---------------------------------------------------------------------------
  section("Capacity and payment corrections");
  await good("small event: 2 places at a 50-seat lawn, both taken", `
    INSERT INTO event (event_id, event_type, client_id, venue_id, event_name, start_at, end_at, max_guests, booking_fee)
      VALUES (11,'Private',2,2,'Small Dinner','2027-05-01 19:00','2027-05-01 22:00',2,5000);
    INSERT INTO attendee (event_id, full_name) VALUES (11,'Guest 1'),(11,'Guest 2')`);
  await reject("T7 event is full", `INSERT INTO attendee (event_id, full_name) VALUES (11,'Guest 3')`, "trg_capacity");
  await reject("T7 max_guests cannot drop below registered guests", `UPDATE event SET max_guests=1 WHERE event_id=11`, "trg_capacity");
  await reject("T7 max_guests cannot exceed the 50-seat lawn", `UPDATE event SET max_guests=60 WHERE event_id=11`, "trg_capacity");
  await good("bounced cheque: Finance discards the submitted Advance", `INSERT INTO payment (payment_id, event_id, stage, amount, due_date) VALUES (110,11,'Advance',1500,'2027-04-01');`
    + pay(110, "Submitted") + pay(110, "Discarded"));
  await reject("T5 a Discarded payment is final", `UPDATE payment SET status='Submitted' WHERE payment_id=110`, "trg_payment_immutable");
  await good("the Advance is re-issued as a new request", `INSERT INTO payment (event_id, stage, amount, due_date) VALUES (11,'Advance',1500,'2027-04-02')`);

  await good("past event (Jan 2026): Advance approved -> Confirmed", `
    INSERT INTO event (event_id, event_type, client_id, venue_id, event_manager_id, event_name, start_at, end_at, max_guests, booking_fee)
      VALUES (12,'Private',1,2,1,'Aqiqa','2026-01-10 18:00','2026-01-10 23:00',40,100000);
    INSERT INTO payment (payment_id, event_id, stage, amount, due_date) VALUES (120,12,'Advance',30000,'2026-01-01');`
    + pay(120, "Submitted") + pay(120, "Approved"));
  await reject("T11 cannot be Completed with 70000 still owed", `UPDATE event SET status='Completed' WHERE event_id=12`, "trg_event_completion");
  await good("Final payment approved, then the event is Completed", `
    INSERT INTO payment (payment_id, event_id, stage, amount, due_date) VALUES (121,12,'Final',70000,'2026-01-10');`
    + pay(121, "Submitted") + pay(121, "Approved") + `UPDATE event SET status='Completed' WHERE event_id=12`);
  await good("client rates the completed event", `UPDATE event SET client_rating=5, client_feedback='Excellent food' WHERE event_id=12`);
  await reject("T11 Completed is final", `UPDATE event SET status='Cancelled' WHERE event_id=12`, "trg_event_completion");
  await reject("T8 no new attendees for an event that is over", `INSERT INTO attendee (event_id, full_name) VALUES (12,'Late guest')`, "trg_attendee_rules");

  // ---------------------------------------------------------------------------
  section("Scenario B: walk-in client, Catering Only at home, custom menu");
  await reject("T13 Catering Only event without a catering order", `
    INSERT INTO event (event_type, client_id, event_name, service_address, start_at, end_at, booking_fee)
      VALUES ('Catering Only',2,'No food?','House 5, DHA','2027-02-02 20:00','2027-02-02 23:00',10000)`, "trg_catering_only_has_order");
  await good("event + custom order + priced dishes in one transaction", `
    INSERT INTO event (event_id, event_type, client_id, event_name, service_address, start_at, end_at, booking_fee)
      VALUES (20,'Catering Only',2,'Home Dinner','House 5, DHA','2027-02-01 20:00','2027-02-01 23:00',10000);
    INSERT INTO catering_order (order_id, event_id, guest_count) VALUES (20,20,40);
    INSERT INTO order_item (order_id, item_id, unit_price) VALUES (20,4,400),(20,8,120)`);
  await check("bill: 42 billed guests (40 + 5 %) x 520 + 10000 standalone fee = 31840",
    `(SELECT billed_guests = 42 AND food_rate = 520 AND total = 31840 FROM v_event_bill WHERE event_id=20)`);
  await reject("T10 custom dish without its price", `INSERT INTO order_item (order_id, item_id) VALUES (20,1)`, "trg_unit_price_rule");
  await reject("T13 the order of a Catering Only event cannot be removed", `DELETE FROM catering_order WHERE order_id=20`, "trg_catering_only_has_order");
  await reject("T8 Catering Only events have no attendees", `INSERT INTO attendee (event_id, full_name) VALUES (20,'X')`, "trg_attendee_rules");

  // ---------------------------------------------------------------------------
  section("Scenario C: Takreebat's public ticketed event");
  await good("Public event created Confirmed with an event manager", `
    INSERT INTO event (event_id, event_type, venue_id, event_manager_id, event_name, start_at, end_at, max_guests, ticket_price, status)
      VALUES (30,'Public',1,1,'Food Festival','2027-04-01 18:00','2027-04-01 23:00',250,2000,'Confirmed')`);
  await reject("T11 a client event cannot be created Confirmed", `
    INSERT INTO event (event_type, client_id, venue_id, event_manager_id, event_name, start_at, end_at, max_guests, booking_fee, status)
      VALUES ('Private',1,1,1,'Skip payment','2027-08-01 18:00','2027-08-01 23:00',50,1000,'Confirmed')`, "trg_event_completion");
  await reject("T12 Public events take no client payments", `INSERT INTO payment (event_id, stage, amount, due_date) VALUES (30,'Advance',100,'2027-03-01')`, "trg_payment_client_only");
  await reject("T8 Public attendee needs a ticket", `INSERT INTO attendee (event_id, full_name) VALUES (30,'Gate crasher')`, "trg_attendee_rules");
  await good("ticket sold at early-bird price", `INSERT INTO attendee (event_id, full_name, ticket_no, amount_paid) VALUES (30,'Visitor','T-0001',1800)`);
  await reject("T1 inactive staff cannot be put on an event", `INSERT INTO event_staff (event_id, staff_id, duty) VALUES (30,6,'Usher')`, "trg_staff_role");
  await good("T1 operations crew assigned", `INSERT INTO event_staff (event_id, staff_id, duty) VALUES (30,5,'Head Waiter')`);
  await reject("T1 expenses recorded only by Finance or Catering Manager", `INSERT INTO expense (event_id, category, amount, recorded_by) VALUES (30,'Transport',5000,1)`, "trg_staff_role");
  await good("T1 Finance records an expense", `INSERT INTO expense (event_id, category, amount, recorded_by) VALUES (30,'Transport',5000,3)`);
  await good("T3 catering for a Public event starts on confirmation alone (no payments)", `
    INSERT INTO catering_order (order_id, event_id, guest_count, catering_manager_id) VALUES (30,30,100,2);
    INSERT INTO order_item (order_id, item_id, unit_price) VALUES (30,4,400);
    UPDATE catering_order SET menu_confirmed_at=now(), guests_confirmed_at=now() WHERE order_id=30;
    UPDATE catering_order SET prep_status='In Preparation' WHERE order_id=30`);
}
