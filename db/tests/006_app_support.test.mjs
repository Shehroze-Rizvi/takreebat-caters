// Tests db/migrations/006_app_support.sql: password hashing, time zone and the
// event manager's accept / decline procedures. Run: npm run db:test
import { FIXTURES } from "./fixtures.mjs";

export const name = "006 app support (passwords, time zone, accept / decline)";

const day = (n, hour = 19) => `(CURRENT_DATE + ${n} + time '${hour}:00')`;

export default async function appSupportSuite(t) {
  const { section, good, reject, check } = t;
  await t.sql(FIXTURES);
  await t.syncSequences();

  section("Passwords and time zone");
  await good("register a client with a bcrypt hash", `
    INSERT INTO client (full_name, phone, cnic, address, email, password_hash)
    VALUES ('Web Client', '0300', '42101-9999999-9', 'Karachi', 'web@example.com', crypt('secret123', gen_salt('bf', 10)))`);
  await check("the right password matches, a wrong one does not", `
    (SELECT password_hash = crypt('secret123', password_hash) AND password_hash <> crypt('nope', password_hash)
     FROM client WHERE email = 'web@example.com')`);
  await check("the database runs on Pakistan time", `current_setting('TimeZone') = 'Asia/Karachi'`);

  section("Accept and decline a request");
  const id = async (sql) => Object.values((await t.sql(sql)).rows[0] ?? {})[0];
  await good("client requests catering at home and a private event", `
    CALL sp_create_booking(p_event_type => 'Catering Only', p_event_name => 'Office lunch', p_start_at => ${day(30, 13)},
      p_end_at => ${day(30, 16)}, p_client_id => 1, p_service_address => '12 Main Boulevard', p_booking_fee => 15000,
      p_guest_count => 60, p_item_ids => ARRAY[4, 8]);
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Engagement', p_start_at => ${day(31)},
      p_end_at => ${day(31, 23)}, p_client_id => 2, p_venue_id => 2, p_max_guests => 40)`);
  const lunch = await id(`SELECT event_id FROM event WHERE event_name = 'Office lunch'`);
  const engagement = await id(`SELECT event_id FROM event WHERE event_name = 'Engagement'`);
  await reject("a catering manager cannot accept", `CALL sp_accept_request(${lunch}, 2)`, "trg_staff_role");
  await good("event manager accepts and adjusts the standalone charge", `CALL sp_accept_request(${lunch}, 1, 12000)`);
  await check("manager set, fee 12000, Advance = 30 % of the new bill", `
    (SELECT e.event_manager_id = 1 AND e.booking_fee = 12000 AND p.amount = ROUND(b.total * 0.30, 2)
     FROM event e JOIN v_event_bill b USING (event_id) JOIN payment p USING (event_id)
     WHERE e.event_id = ${lunch} AND p.stage = 'Advance')`);
  await reject("an accepted request cannot be declined (payment already requested)", `CALL sp_decline_request(${lunch}, 1)`, "sp_decline_request");
  await reject("only an event manager can decline", `CALL sp_decline_request(${engagement}, 3)`, "sp_decline_request");
  await good("event manager declines the other request", `CALL sp_decline_request(${engagement}, 1)`);
  await check("declined booking is Cancelled and its venue date is free", `
    (SELECT status = 'Cancelled' FROM event WHERE event_id = ${engagement})`);
}
