// Tests db/migrations/001_tables.sql: valid rows are accepted and rule-breaking rows are
// rejected by the expected constraint. Runs in one transaction that is always rolled
// back, so it leaves no data behind. Run: npm run db:test (after npm run db:migrate).
try { process.loadEnvFile(".env.local"); } catch {}
import pg from "pg";
const { Client } = pg;

// Move every SERIAL counter past the highest id inserted explicitly.
const SYNC = `DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT table_name t, column_name k FROM information_schema.columns
           WHERE table_schema='public' AND column_default LIKE 'nextval%' LOOP
    EXECUTE format('SELECT setval(pg_get_serial_sequence(%L,%L), COALESCE((SELECT MAX(%I) FROM %I),0)+1, false)', r.t, r.k, r.k, r.t);
  END LOOP; END $$`;
const c = new Client({ connectionString: process.env.DATABASE_URL });

async function main() {
  await c.connect();
  await c.query("BEGIN");
  let pass = 0, fail = 0;
  const good = async (label, sql) => {
    await c.query("SAVEPOINT s");
    try { await c.query(sql); await c.query("RELEASE SAVEPOINT s"); console.log("  ok    ", label); pass++; }
    catch (e) { await c.query("ROLLBACK TO SAVEPOINT s"); console.log("  FAIL  ", label, "->", e.message); fail++; }
  };
  const reject = async (label, sql, expect) => {
    await c.query("SAVEPOINT s");
    try { await c.query(sql); await c.query("ROLLBACK TO SAVEPOINT s"); console.log("  FAIL  ", label, "-> was accepted"); fail++; }
    catch (e) {
      await c.query("ROLLBACK TO SAVEPOINT s");
      const hit = (e.constraint || "") === expect;
      console.log(hit ? "  ok    " : "  FAIL  ", label, "-> rejected by", e.constraint || e.message);
      if (hit) pass++; else fail++;
    }
  };

  console.log("Valid data:");
  await good("staff (5 roles)", `INSERT INTO staff (staff_id, full_name, phone, role, email, password_hash) VALUES
    (1,'Ayesha EM','0300','Event Manager','em@t.pk','x'), (2,'Bilal CM','0301','Catering Manager','cm@t.pk','x'),
    (3,'Sana Fin','0302','Finance','fin@t.pk','x'), (4,'Admin','0303','Admin','admin@t.pk','x');
    INSERT INTO staff (staff_id, full_name, phone, role) VALUES (5,'Waiter','0304','Operations')`);
  await good("walk-in client (no login)", `INSERT INTO client (client_id, full_name, phone, cnic, address) VALUES (1,'Ali Khan','03001234567','42101-1234567-1','Karachi')`);
  await good("online client", `INSERT INTO client (client_id, full_name, phone, cnic, address, email, password_hash) VALUES (2,'Sara','0300','42101-7654321-2','Karachi','sara@x.pk','h')`);
  await good("venue", `INSERT INTO venue (venue_id, venue_name, address, city, capacity, rental_fee) VALUES (1,'Grand Hall','Shahrah-e-Faisal','Karachi',300,150000)`);
  await good("vendor", `INSERT INTO vendor (vendor_id, vendor_name, phone, speciality) VALUES (1,'BBQ Bros','0311','BBQ counter')`);
  await good("Silver package", `INSERT INTO package (package_id, package_name, starter_count, main_count, dessert_count, live_counter_count, price_per_item) VALUES (1,'Silver',2,3,1,1,250)`);
  await good("menu items + live counter", `INSERT INTO menu_item (item_id, item_name, category, price_per_head, flat_fee) VALUES
    (1,'Chicken Corn Soup','Starter',150,NULL),(2,'Chicken Karahi','Main',400,NULL),(3,'Kheer','Dessert',120,NULL),(4,'BBQ Live Counter','Live Counter',NULL,50000)`);
  await good("Private event (Requested, no manager yet)", `INSERT INTO event (event_id, event_type, client_id, venue_id, event_name, start_at, end_at, max_guests, booking_fee) VALUES
    (1,'Private',1,1,'Ali & Sara Walima','2027-03-10 19:00','2027-03-11 01:00',150,150000)`);
  await good("Public event (Confirmed with manager)", `INSERT INTO event (event_id, event_type, venue_id, event_manager_id, event_name, start_at, end_at, max_guests, ticket_price, status) VALUES
    (2,'Public',1,1,'Food Festival','2027-04-01 18:00','2027-04-01 23:00',250,2000,'Confirmed')`);
  await good("Catering Only event", `INSERT INTO event (event_id, event_type, client_id, event_name, service_address, start_at, end_at, booking_fee) VALUES
    (3,'Catering Only',2,'Home Dinner','House 5, DHA','2027-03-10 20:00','2027-03-10 23:00',10000)`);
  await good("Cancelled event frees venue date", `UPDATE event SET status='Cancelled' WHERE event_id=1;
    INSERT INTO event (event_id, event_type, client_id, venue_id, event_name, start_at, end_at, max_guests, booking_fee) VALUES
    (4,'Private',2,1,'Mehndi','2027-03-10 18:00','2027-03-10 23:00',100,150000); UPDATE event SET status='Requested' WHERE event_id=4`);
  await good("package catering order", `INSERT INTO catering_order (order_id, event_id, package_id, package_rate, guest_count) VALUES (1,4,1,250,100)`);
  await good("custom catering order", `INSERT INTO catering_order (order_id, event_id, guest_count) VALUES (2,3,40)`);
  await good("order items (package food NULL price, counter with vendor)", `INSERT INTO order_item (order_id, item_id, unit_price, vendor_id, vendor_cost) VALUES (1,1,NULL,NULL,NULL),(1,4,50000,1,30000)`);
  await good("guest count change", `INSERT INTO order_change (order_id, change_type, old_guest_count, new_guest_count, service_charge) VALUES (1,'Guest Count',100,120,7500)`);
  await good("menu change", `INSERT INTO order_change (order_id, change_type, description) VALUES (1,'Menu','Swapped soup')`);
  await good("payment Sent -> Approved", `INSERT INTO payment (payment_id, event_id, stage, amount, due_date) VALUES (1,4,'Advance',50000,'2027-02-01');
    UPDATE payment SET status='Approved', method='Cash', paid_at=now(), reviewed_by=3, reviewed_at=now() WHERE payment_id=1`);
  await c.query(SYNC);
  await good("Discarded advance can be re-issued", `INSERT INTO payment (event_id, stage, amount, due_date, status, method, paid_at, reviewed_by, reviewed_at) VALUES (3,'Advance',9000,'2027-02-01','Discarded','Card',now(),3,now());
    INSERT INTO payment (event_id, stage, amount, due_date) VALUES (3,'Advance',9000,'2027-02-02')`);
  await good("two Change Advance rows allowed", `INSERT INTO payment (event_id, stage, amount, due_date) VALUES (4,'Change Advance',100,'2027-03-08'),(4,'Change Advance',200,'2027-03-09')`);
  await good("guest-list attendee (auto QR)", `INSERT INTO attendee (event_id, full_name) VALUES (4,'Uncle Javed')`);
  await good("ticket attendee", `INSERT INTO attendee (event_id, full_name, ticket_no, amount_paid) VALUES (2,'Visitor','T-0001',1800)`);
  await good("event staff + rating", `INSERT INTO event_staff (event_id, staff_id, duty, rating) VALUES (4,5,'Head Waiter',4)`);
  await good("expense", `INSERT INTO expense (event_id, category, amount, recorded_by) VALUES (4,'Ingredients',40000,2)`);

  await c.query(SYNC);
  console.log("Invalid data (must be rejected):");
  await reject("bad CNIC format", `INSERT INTO client (full_name, phone, cnic, address) VALUES ('X','0','4210112345671','K')`, "chk_client_cnic");
  await reject("duplicate CNIC", `INSERT INTO client (full_name, phone, cnic, address) VALUES ('X','0','42101-1234567-1','K')`, "uq_client_cnic");
  await reject("password without email", `INSERT INTO client (full_name, phone, cnic, address, password_hash) VALUES ('X','0','42101-0000000-0','K','h')`, "chk_client_login");
  await reject("manager without login", `INSERT INTO staff (full_name, phone, role) VALUES ('X','0','Finance')`, "chk_staff_login");
  await reject("unknown staff role", `INSERT INTO staff (full_name, phone, role, email, password_hash) VALUES ('X','0','Chef','c@t.pk','x')`, "chk_staff_role");
  await reject("package with no food", `INSERT INTO package (package_name, starter_count, main_count, dessert_count, live_counter_count, price_per_item) VALUES ('Empty',0,0,0,1,100)`, "chk_package_food");
  await reject("live counter priced per head", `INSERT INTO menu_item (item_name, category, price_per_head) VALUES ('Pasta Station','Live Counter',100)`, "chk_menu_pricing");
  await reject("DOUBLE BOOKING same venue same day", `INSERT INTO event (event_type, client_id, venue_id, event_name, start_at, end_at, max_guests, booking_fee) VALUES ('Private',1,1,'Clash','2027-03-10 12:00','2027-03-10 15:00',50,1000)`, "uq_event_venue_date");
  await reject("Public event with a client", `INSERT INTO event (event_type, client_id, venue_id, event_name, start_at, end_at, max_guests, ticket_price) VALUES ('Public',1,1,'P','2027-05-01 10:00','2027-05-01 12:00',10,100)`, "chk_event_fields");
  await reject("Catering Only with a venue", `INSERT INTO event (event_type, client_id, venue_id, event_name, service_address, start_at, end_at, booking_fee) VALUES ('Catering Only',1,1,'C','addr','2027-05-02 10:00','2027-05-02 12:00',100)`, "chk_event_fields");
  await reject("end before start", `INSERT INTO event (event_type, client_id, venue_id, event_name, start_at, end_at, max_guests, booking_fee) VALUES ('Private',1,1,'T','2027-06-01 10:00','2027-06-01 09:00',10,100)`, "chk_event_times");
  await reject("Confirmed without event manager", `UPDATE event SET status='Confirmed' WHERE event_id=4`, "chk_event_manager");
  await reject("feedback before Completed", `UPDATE event SET client_rating=5 WHERE event_id=4`, "chk_event_feedback");
  await reject("Public event with discount", `UPDATE event SET discount_pct=3 WHERE event_id=2`, "chk_event_discount");
  await reject("second order for same event", `INSERT INTO catering_order (event_id, guest_count) VALUES (4,10)`, "uq_order_event");
  await reject("package without rate snapshot", `INSERT INTO catering_order (event_id, package_id, guest_count) VALUES (2,1,10)`, "chk_order_package");
  await reject("PREP before confirmation", `UPDATE catering_order SET prep_status='In Preparation' WHERE order_id=1`, "chk_order_prep_gate");
  await reject("vendor without cost", `INSERT INTO order_item (order_id, item_id, vendor_id) VALUES (1,2,1)`, "chk_item_vendor_cost");
  await reject("guest change with same count", `INSERT INTO order_change (order_id, change_type, old_guest_count, new_guest_count) VALUES (1,'Guest Count',120,120)`, "chk_change_fields");
  await reject("menu change with service charge", `INSERT INTO order_change (order_id, change_type, service_charge) VALUES (1,'Menu',500)`, "chk_change_fields");
  await reject("second live Advance", `INSERT INTO payment (event_id, stage, amount, due_date) VALUES (4,'Advance',1,'2027-02-01')`, "uq_payment_event_stage");
  await reject("Approved without reviewer", `INSERT INTO payment (event_id, stage, amount, due_date, status, method, paid_at) VALUES (4,'Final',1,'2027-03-10','Approved','Cash',now())`, "chk_payment_review");
  await reject("Submitted without method", `INSERT INTO payment (event_id, stage, amount, due_date, status) VALUES (4,'Final',1,'2027-03-10','Submitted')`, "chk_payment_paid");
  await reject("zero payment", `INSERT INTO payment (event_id, stage, amount, due_date) VALUES (4,'Refund',0,'2027-03-10')`, "chk_payment_amount");
  await reject("ticket without amount", `INSERT INTO attendee (event_id, full_name, ticket_no) VALUES (2,'Y','T-0002')`, "chk_attendee_ticket");
  await reject("duplicate ticket number", `INSERT INTO attendee (event_id, full_name, ticket_no, amount_paid) VALUES (2,'Z','T-0001',1)`, "uq_attendee_ticket");
  await reject("rating 6", `UPDATE event_staff SET rating=6`, "chk_event_staff_r");
  await reject("unknown expense category", `INSERT INTO expense (event_id, category, amount, recorded_by) VALUES (4,'Fuel',10,2)`, "chk_expense_category");

  await c.query("ROLLBACK");
  console.log(`\n${pass} passed, ${fail} failed (all changes rolled back)`);
  await c.end();
  process.exit(fail ? 1 : 0);
}
main().catch(async (e) => { console.error(e); try { await c.query("ROLLBACK"); await c.end(); } catch {} process.exit(1); });
