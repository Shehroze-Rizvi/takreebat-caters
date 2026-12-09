-- =============================================================================
-- 001_sample_data.sql — realistic sample data for development and the demo.
-- Run on an empty database: npm run db:seed (or npm run db:reset).
--
-- Every booking goes through the real stored procedures and triggers, so the
-- data obeys all business rules. Dates are relative to the day the seed runs:
-- completed events in the last 5 months, upcoming events in the next 6 weeks.
--
-- All people are fictional. Development logins (staff and the clients with an
-- email) share the password  takreebat123  — for local/dev use only.
--   staff:   admin@ / hina@ / kamran@ / faisal@ / nadia@ / ayesha@ / usman@  takreebat.pk
--   clients: *@example.com
-- =============================================================================

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM staff) OR EXISTS (SELECT 1 FROM event) THEN
        RAISE EXCEPTION 'The database already has data. Run npm run db:reset to start from an empty database.';
    END IF;
END $$;

CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- crypt() / gen_salt() for bcrypt password hashes


-- -----------------------------------------------------------------------------
-- Reference data
-- -----------------------------------------------------------------------------
INSERT INTO staff (full_name, phone, role, email, password_hash, is_active) VALUES
  ('Zara Malik',     '0300-1110001', 'Admin',            'admin@takreebat.pk',  crypt('takreebat123', gen_salt('bf', 10)), TRUE),
  ('Hina Siddiqui',  '0300-1110002', 'Event Manager',    'hina@takreebat.pk',   crypt('takreebat123', gen_salt('bf', 10)), TRUE),
  ('Kamran Javed',   '0300-1110003', 'Event Manager',    'kamran@takreebat.pk', crypt('takreebat123', gen_salt('bf', 10)), TRUE),
  ('Faisal Qureshi', '0300-1110004', 'Catering Manager', 'faisal@takreebat.pk', crypt('takreebat123', gen_salt('bf', 10)), TRUE),
  ('Nadia Hussain',  '0300-1110005', 'Catering Manager', 'nadia@takreebat.pk',  crypt('takreebat123', gen_salt('bf', 10)), TRUE),
  ('Ayesha Rahman',  '0300-1110006', 'Finance',          'ayesha@takreebat.pk', crypt('takreebat123', gen_salt('bf', 10)), TRUE),
  ('Usman Tariq',    '0300-1110007', 'Finance',          'usman@takreebat.pk',  crypt('takreebat123', gen_salt('bf', 10)), TRUE),
  ('Tariq Mehmood',  '0300-1110008', 'Event Manager',    'tariq@takreebat.pk',  crypt('takreebat123', gen_salt('bf', 10)), FALSE);

INSERT INTO staff (full_name, phone, role) VALUES
  ('Imran Ali',   '0311-2220001', 'Operations'),
  ('Bashir Ahmed','0311-2220002', 'Operations'),
  ('Saleem Khan', '0311-2220003', 'Operations'),
  ('Rizwan Shah', '0311-2220004', 'Operations'),
  ('Adeel Raza',  '0311-2220005', 'Operations'),
  ('Junaid Iqbal','0311-2220006', 'Operations');

INSERT INTO client (full_name, phone, cnic, address, email, password_hash) VALUES
  ('Ali Raza',      '0321-5550001', '42101-5550001-1', 'House 12, Block 5, Clifton, Karachi',                 'ali.raza@example.com',      crypt('takreebat123', gen_salt('bf', 10))),
  ('Sana Farooq',   '0321-5550002', '42201-5550002-2', 'Flat 4B, Sea View Apartments, DHA Phase 5, Karachi',  'sana.farooq@example.com',   crypt('takreebat123', gen_salt('bf', 10))),
  ('Bilal Ahmed',   '0321-5550003', '42101-5550003-3', 'Office 301, Business Avenue, Shahrah-e-Faisal, Karachi','bilal.ahmed@example.com', crypt('takreebat123', gen_salt('bf', 10))),
  ('Omar Sheikh',   '0321-5550004', '42301-5550004-4', 'House 7, Street 3, Gulshan-e-Iqbal Block 13, Karachi', 'omar.sheikh@example.com',   crypt('takreebat123', gen_salt('bf', 10))),
  ('Saad Khan',     '0321-5550005', '42101-5550005-5', 'House 88, Phase 6, DHA, Karachi',                      'saad.khan@example.com',     crypt('takreebat123', gen_salt('bf', 10))),
  ('Hassan Mirza',  '0321-5550006', '42201-5550006-6', 'House 21, Block 2, PECHS, Karachi',                    'hassan.mirza@example.com',  crypt('takreebat123', gen_salt('bf', 10)));
INSERT INTO client (full_name, phone, cnic, address) VALUES          -- walk-in / phone clients, no login
  ('Fatima Zaidi',  '0333-5550007', '42101-5550007-7', 'House 3, Block H, North Nazimabad, Karachi'),
  ('Rabia Anwar',   '0333-5550008', '42301-5550008-8', 'Flat 12, Al-Noor Heights, Gulistan-e-Jauhar, Karachi'),
  ('Mehwish Ali',   '0333-5550009', '42201-5550009-9', 'House 45, Block 7, Federal B Area, Karachi');

INSERT INTO venue (venue_name, address, city, capacity, rental_fee) VALUES
  ('Grand Marquee',         'Main Rashid Minhas Road, Karachi',     'Karachi', 500, 250000),
  ('Rose Garden Lawn',      'Khayaban-e-Ittehad, DHA, Karachi',     'Karachi', 300, 150000),
  ('Crystal Banquet Hall',  'Shahrah-e-Faisal, Karachi',            'Karachi', 200, 120000),
  ('Terrace Hall',          'Clifton Block 4, Karachi',             'Karachi',  80,  50000);

INSERT INTO vendor (vendor_name, phone, speciality) VALUES
  ('Lahori BBQ Masters', '0345-7770001', 'BBQ live counter'),
  ('Pasta Point',        '0345-7770002', 'Live pasta station'),
  ('Chaat Corner',       '0345-7770003', 'Chaat and gol gappay counter'),
  ('Tandoor Express',    '0345-7770004', 'Live tandoor and naan');

INSERT INTO package (package_name, starter_count, main_count, dessert_count, live_counter_count, price_per_item) VALUES
  ('Silver',   2, 3, 1, 1, 450),
  ('Gold',     3, 4, 2, 2, 550),
  ('Platinum', 4, 5, 3, 3, 700);

INSERT INTO menu_item (item_name, category, price_per_head, flat_fee) VALUES
  ('Chicken Corn Soup',  'Starter', 180, NULL),
  ('Hot & Sour Soup',    'Starter', 200, NULL),
  ('Seekh Kebab',        'Starter', 250, NULL),
  ('Chicken Tikka',      'Starter', 260, NULL),
  ('Dahi Baray',         'Starter', 150, NULL),
  ('Chicken Samosa',     'Starter', 140, NULL),
  ('Fruit Chaat',        'Starter', 160, NULL),
  ('Chicken Karahi',     'Main',    520, NULL),
  ('Mutton Karahi',      'Main',    750, NULL),
  ('Chicken Biryani',    'Main',    450, NULL),
  ('Mutton Biryani',     'Main',    620, NULL),
  ('Chicken Qorma',      'Main',    480, NULL),
  ('Mutton Qorma',       'Main',    680, NULL),
  ('Beef Nihari',        'Main',    600, NULL),
  ('Daal Makhni',        'Main',    300, NULL),
  ('Vegetable Jalfrezi', 'Main',    320, NULL),
  ('Kheer',              'Dessert', 180, NULL),
  ('Gajar Halwa',        'Dessert', 220, NULL),
  ('Gulab Jamun',        'Dessert', 160, NULL),
  ('Shahi Tukray',       'Dessert', 240, NULL),
  ('Ice Cream',          'Dessert', 150, NULL),
  ('BBQ Live Counter',   'Live Counter', NULL, 60000),
  ('Pasta Station',      'Live Counter', NULL, 45000),
  ('Chaat Counter',      'Live Counter', NULL, 35000),
  ('Live Tandoor',       'Live Counter', NULL, 40000);


-- -----------------------------------------------------------------------------
-- Seed-only helpers (temporary functions, dropped at the end of this file)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pg_temp.at(p_days INTEGER, p_hour INTEGER DEFAULT 19) RETURNS TIMESTAMP
LANGUAGE sql AS $$ SELECT (CURRENT_DATE + p_days) + make_time(p_hour, 0, 0) $$;

CREATE OR REPLACE FUNCTION pg_temp.sid(p_email TEXT) RETURNS INTEGER
LANGUAGE sql AS $$ SELECT staff_id FROM staff WHERE email = p_email OR full_name = p_email $$;
CREATE OR REPLACE FUNCTION pg_temp.cid(p_name TEXT) RETURNS INTEGER
LANGUAGE sql AS $$ SELECT client_id FROM client WHERE full_name = p_name $$;
CREATE OR REPLACE FUNCTION pg_temp.vid(p_name TEXT) RETURNS INTEGER
LANGUAGE sql AS $$ SELECT venue_id FROM venue WHERE venue_name = p_name $$;
CREATE OR REPLACE FUNCTION pg_temp.pid(p_name TEXT) RETURNS INTEGER
LANGUAGE sql AS $$ SELECT package_id FROM package WHERE package_name = p_name $$;
CREATE OR REPLACE FUNCTION pg_temp.oid_of(p_event INTEGER) RETURNS INTEGER
LANGUAGE sql AS $$ SELECT order_id FROM catering_order WHERE event_id = p_event $$;

CREATE OR REPLACE FUNCTION pg_temp.items(VARIADIC p_names TEXT[]) RETURNS INTEGER[]
LANGUAGE plpgsql AS $$
DECLARE ids INTEGER[];
BEGIN
    SELECT array_agg(item_id) INTO ids FROM menu_item WHERE item_name = ANY (p_names);
    IF cardinality(ids) IS DISTINCT FROM cardinality(p_names) THEN
        RAISE EXCEPTION 'Unknown dish in %', p_names;
    END IF;
    RETURN ids;
END $$;

-- Pays the open request of a stage (requesting it first for the main stages)
-- and has Finance approve it, with the payment back-dated to p_paid_at.
CREATE OR REPLACE FUNCTION pg_temp.pay(p_event INTEGER, p_stage TEXT, p_paid_at TIMESTAMP, p_method TEXT DEFAULT 'Bank Transfer')
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    pid  INTEGER;
    tmp  INTEGER;
BEGIN
    SELECT payment_id INTO pid FROM payment
    WHERE event_id = p_event AND stage = p_stage AND status = 'Sent' ORDER BY payment_id LIMIT 1;
    IF pid IS NULL AND p_stage IN ('Advance', 'Guest Confirmation', 'Final') THEN
        CALL sp_request_payment(p_event, p_stage, pid);
    END IF;
    IF pid IS NULL THEN
        RETURN;
    END IF;
    CALL sp_submit_payment(pid, p_method, 'REF-' || lpad(pid::TEXT, 5, '0'), p_paid_at);
    CALL sp_review_payment(pid, pg_temp.sid('ayesha@takreebat.pk'), TRUE, tmp);
END $$;

-- Catering manager cooks and serves the food.
CREATE OR REPLACE FUNCTION pg_temp.serve(p_event INTEGER, p_cm TEXT) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE catering_order SET catering_manager_id = pg_temp.sid(p_cm) WHERE event_id = p_event;
    UPDATE catering_order SET prep_status = 'In Preparation' WHERE event_id = p_event;
    UPDATE catering_order SET prep_status = 'Served' WHERE event_id = p_event;
END $$;

-- Final payment on the day, event Completed, client feedback.
CREATE OR REPLACE FUNCTION pg_temp.complete(p_event INTEGER, p_final_paid_at TIMESTAMP,
                                 p_rating SMALLINT DEFAULT NULL, p_feedback TEXT DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM event WHERE event_id = p_event AND client_id IS NOT NULL) THEN
        PERFORM pg_temp.pay(p_event, 'Final', p_final_paid_at);
    END IF;
    UPDATE event SET status = 'Completed' WHERE event_id = p_event;
    IF p_rating IS NOT NULL THEN
        UPDATE event SET client_rating = p_rating, client_feedback = p_feedback WHERE event_id = p_event;
    END IF;
END $$;

-- Crew on an event, rated by the event manager.
CREATE OR REPLACE FUNCTION pg_temp.crew(p_event INTEGER, p_rows TEXT[][]) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE i INTEGER;
BEGIN
    FOR i IN 1 .. array_length(p_rows, 1) LOOP
        INSERT INTO event_staff (event_id, staff_id, duty, rating)
        VALUES (p_event, pg_temp.sid(p_rows[i][1]), p_rows[i][2], NULLIF(p_rows[i][3], '')::SMALLINT);
    END LOOP;
END $$;


-- -----------------------------------------------------------------------------
-- Events
-- -----------------------------------------------------------------------------
DO $$
DECLARE
    ev   INTEGER;
    rid  INTEGER;
    refund NUMERIC;
    a    INTEGER; b INTEGER; c INTEGER;
    fin  INTEGER := pg_temp.sid('ayesha@takreebat.pk');
    cm1  INTEGER := pg_temp.sid('faisal@takreebat.pk');
    cm2  INTEGER := pg_temp.sid('nadia@takreebat.pk');
BEGIN
    -- ===================== Completed events (history) =========================

    -- 1. Gold wedding, 250 -> 270 guests, two vendor counters (~5 months ago)
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Raza-Farooq Walima',
        p_start_at => pg_temp.at(-150), p_end_at => pg_temp.at(-149, 1),
        p_client_id => pg_temp.cid('Ali Raza'), p_venue_id => pg_temp.vid('Grand Marquee'),
        p_event_manager_id => pg_temp.sid('hina@takreebat.pk'),
        p_guest_count => 250, p_package_id => pg_temp.pid('Gold'),
        p_item_ids => pg_temp.items('Chicken Corn Soup', 'Seekh Kebab', 'Chicken Tikka',
                                    'Mutton Karahi', 'Chicken Biryani', 'Chicken Qorma', 'Beef Nihari',
                                    'Kheer', 'Gulab Jamun', 'BBQ Live Counter', 'Live Tandoor'),
        p_event_id => ev);
    UPDATE order_item oi SET vendor_id = v.vendor_id, vendor_cost = x.cost
    FROM (VALUES ('BBQ Live Counter', 'Lahori BBQ Masters', 38000), ('Live Tandoor', 'Tandoor Express', 22000)) x(item, vendor, cost)
    JOIN menu_item mi ON mi.item_name = x.item
    JOIN vendor v ON v.vendor_name = x.vendor
    WHERE oi.order_id = pg_temp.oid_of(ev) AND oi.item_id = mi.item_id;
    PERFORM pg_temp.pay(ev, 'Advance', pg_temp.at(-175, 12));
    PERFORM pg_temp.pay(ev, 'Guest Confirmation', pg_temp.at(-156, 12));
    CALL sp_change_guest_count(pg_temp.oid_of(ev), 270);              -- last-minute: Change Advance
    PERFORM pg_temp.pay(ev, 'Change Advance', pg_temp.at(-152, 12), 'Cash');
    PERFORM pg_temp.serve(ev, 'faisal@takreebat.pk');
    PERFORM pg_temp.crew(ev, ARRAY[['Imran Ali','Head Waiter','5'],['Bashir Ahmed','Chef','5'],
                                   ['Adeel Raza','Waiter','4'],['Junaid Iqbal','Waiter','4'],['Rizwan Shah','Driver','5']]);
    INSERT INTO expense (event_id, category, description, amount, expense_date, recorded_by) VALUES
      (ev, 'Ingredients', 'Meat, rice, spices, dairy', 420000, CURRENT_DATE - 151, cm1),
      (ev, 'Staff Wages', 'Extra waiters for 270 guests', 65000, CURRENT_DATE - 150, fin),
      (ev, 'Transport',   'Two trucks to Grand Marquee', 18000, CURRENT_DATE - 150, fin);
    PERFORM pg_temp.complete(ev, pg_temp.at(-150, 22), 5::SMALLINT, 'Excellent food and service, guests loved the BBQ.');
    UPDATE order_item SET vendor_rating = 5 WHERE order_id = pg_temp.oid_of(ev) AND vendor_id IS NOT NULL;

    -- 2. Silver mehndi at the lawn with a chaat counter (~4 months ago)
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Farooq Mehndi',
        p_start_at => pg_temp.at(-120), p_end_at => pg_temp.at(-120, 23),
        p_client_id => pg_temp.cid('Sana Farooq'), p_venue_id => pg_temp.vid('Rose Garden Lawn'),
        p_event_manager_id => pg_temp.sid('kamran@takreebat.pk'),
        p_guest_count => 150, p_package_id => pg_temp.pid('Silver'),
        p_item_ids => pg_temp.items('Chicken Samosa', 'Dahi Baray', 'Chicken Karahi', 'Chicken Biryani',
                                    'Daal Makhni', 'Gajar Halwa', 'Chaat Counter'),
        p_event_id => ev);
    UPDATE order_item SET vendor_id = (SELECT vendor_id FROM vendor WHERE vendor_name = 'Chaat Corner'), vendor_cost = 20000
    WHERE order_id = pg_temp.oid_of(ev) AND item_id = (SELECT item_id FROM menu_item WHERE item_name = 'Chaat Counter');
    PERFORM pg_temp.pay(ev, 'Advance', pg_temp.at(-140, 12));
    PERFORM pg_temp.pay(ev, 'Guest Confirmation', pg_temp.at(-126, 12));
    PERFORM pg_temp.serve(ev, 'nadia@takreebat.pk');
    PERFORM pg_temp.crew(ev, ARRAY[['Imran Ali','Head Waiter','4'],['Saleem Khan','Chef','4'],['Adeel Raza','Waiter','3']]);
    INSERT INTO expense (event_id, category, description, amount, expense_date, recorded_by) VALUES
      (ev, 'Ingredients', 'Chicken, rice, lentils', 160000, CURRENT_DATE - 121, cm2),
      (ev, 'Transport',   NULL,                     9000,   CURRENT_DATE - 120, fin);
    PERFORM pg_temp.complete(ev, pg_temp.at(-120, 21), 4::SMALLINT, 'Great evening, but the dessert ran short.');
    UPDATE order_item SET vendor_rating = 4 WHERE order_id = pg_temp.oid_of(ev) AND vendor_id IS NOT NULL;

    -- 3. Corporate dinner delivered to an office, custom menu (~3 months ago)
    CALL sp_create_booking(p_event_type => 'Catering Only', p_event_name => 'Annual Corporate Dinner',
        p_start_at => pg_temp.at(-90, 20), p_end_at => pg_temp.at(-90, 23),
        p_client_id => pg_temp.cid('Bilal Ahmed'),
        p_service_address => 'Office 301, Business Avenue, Shahrah-e-Faisal, Karachi',
        p_booking_fee => 25000, p_event_manager_id => pg_temp.sid('hina@takreebat.pk'), p_guest_count => 60,
        p_item_ids => pg_temp.items('Hot & Sour Soup', 'Chicken Tikka', 'Mutton Biryani', 'Chicken Karahi',
                                    'Vegetable Jalfrezi', 'Shahi Tukray'),
        p_event_id => ev);
    PERFORM pg_temp.pay(ev, 'Advance', pg_temp.at(-100, 12));
    PERFORM pg_temp.pay(ev, 'Guest Confirmation', pg_temp.at(-95, 12));
    PERFORM pg_temp.serve(ev, 'faisal@takreebat.pk');
    PERFORM pg_temp.crew(ev, ARRAY[['Rizwan Shah','Driver','5'],['Junaid Iqbal','Waiter','5']]);
    INSERT INTO expense (event_id, category, description, amount, expense_date, recorded_by) VALUES
      (ev, 'Ingredients', NULL,                      75000, CURRENT_DATE - 91, cm1),
      (ev, 'Transport',   'Van and setup at office',  8000, CURRENT_DATE - 90, fin);
    PERFORM pg_temp.complete(ev, pg_temp.at(-90, 23), 5::SMALLINT, 'Punctual delivery and very professional staff.');

    -- 4. Birthday, Silver, no live counter (~2 months ago)
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Ali Raza Birthday Dinner',
        p_start_at => pg_temp.at(-60), p_end_at => pg_temp.at(-60, 23),
        p_client_id => pg_temp.cid('Ali Raza'), p_venue_id => pg_temp.vid('Crystal Banquet Hall'),
        p_event_manager_id => pg_temp.sid('kamran@takreebat.pk'),
        p_guest_count => 100, p_package_id => pg_temp.pid('Silver'),
        p_item_ids => pg_temp.items('Fruit Chaat', 'Chicken Samosa', 'Chicken Biryani', 'Chicken Qorma',
                                    'Daal Makhni', 'Ice Cream'),
        p_event_id => ev);
    PERFORM pg_temp.pay(ev, 'Advance', pg_temp.at(-75, 12));
    PERFORM pg_temp.pay(ev, 'Guest Confirmation', pg_temp.at(-66, 12));
    PERFORM pg_temp.serve(ev, 'nadia@takreebat.pk');
    PERFORM pg_temp.crew(ev, ARRAY[['Imran Ali','Head Waiter','5'],['Saleem Khan','Chef','4']]);
    INSERT INTO expense (event_id, category, description, amount, expense_date, recorded_by) VALUES
      (ev, 'Ingredients', NULL, 98000, CURRENT_DATE - 61, cm2);
    PERFORM pg_temp.complete(ev, pg_temp.at(-60, 22), 4::SMALLINT, 'Good food, hall was a bit warm.');

    -- 5. Takreebat's own public food festival with ticket sales (~6 weeks ago).
    --    Tickets can only be sold before an event is over, so the festival is
    --    created in the future, sells its tickets, and is then moved to its date.
    CALL sp_create_booking(p_event_type => 'Public', p_event_name => 'Karachi Food Festival',
        p_start_at => pg_temp.at(400, 18), p_end_at => pg_temp.at(400, 23),
        p_venue_id => pg_temp.vid('Grand Marquee'), p_max_guests => 300, p_ticket_price => 2000,
        p_event_manager_id => pg_temp.sid('hina@takreebat.pk'), p_guest_count => 200,
        p_item_ids => pg_temp.items('Seekh Kebab', 'Chicken Biryani', 'Beef Nihari', 'Gulab Jamun', 'BBQ Live Counter'),
        p_event_id => ev);
    UPDATE order_item SET vendor_id = (SELECT vendor_id FROM vendor WHERE vendor_name = 'Lahori BBQ Masters'), vendor_cost = 40000
    WHERE order_id = pg_temp.oid_of(ev) AND item_id = (SELECT item_id FROM menu_item WHERE item_name = 'BBQ Live Counter');
    CALL sp_confirm_menu(pg_temp.oid_of(ev));
    CALL sp_confirm_guests(pg_temp.oid_of(ev));
    INSERT INTO attendee (event_id, full_name, phone, ticket_no, amount_paid, registered_at, checked_in_at)
    SELECT ev, 'Festival Guest ' || i, '0300-90' || lpad(i::TEXT, 5, '0'), 'KFF-' || lpad(i::TEXT, 4, '0'),
           CASE WHEN i <= 40 THEN 1500 ELSE 2000 END,                     -- first 40 at the early-bird price
           pg_temp.at(-75 + i / 4, 12),
           CASE WHEN i <= 110 THEN pg_temp.at(-45, 19) END                -- 10 no-shows
    FROM generate_series(1, 120) i;
    PERFORM pg_temp.serve(ev, 'faisal@takreebat.pk');
    UPDATE event SET start_at = pg_temp.at(-45, 18), end_at = pg_temp.at(-45, 23) WHERE event_id = ev;
    PERFORM pg_temp.crew(ev, ARRAY[['Imran Ali','Head Waiter','5'],['Bashir Ahmed','Chef','5'],['Saleem Khan','Chef','4'],
                                   ['Adeel Raza','Waiter','4'],['Junaid Iqbal','Waiter','3']]);
    INSERT INTO expense (event_id, category, description, amount, expense_date, recorded_by) VALUES
      (ev, 'Ingredients', 'Food for 200 festival guests', 180000, CURRENT_DATE - 46, cm1),
      (ev, 'Equipment',   'Stage, lights and sound',       45000, CURRENT_DATE - 46, fin),
      (ev, 'Staff Wages', NULL,                            40000, CURRENT_DATE - 45, fin),
      (ev, 'Other',       'Social media advertising',      25000, CURRENT_DATE - 70, fin);
    PERFORM pg_temp.complete(ev, NULL);

    -- 6. Aqiqa for a walk-in client, cash payments, a kitchen loss, not yet rated (~3 weeks ago)
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Zaidi Aqiqa',
        p_start_at => pg_temp.at(-25, 13), p_end_at => pg_temp.at(-25, 17),
        p_client_id => pg_temp.cid('Fatima Zaidi'), p_venue_id => pg_temp.vid('Terrace Hall'),
        p_event_manager_id => pg_temp.sid('kamran@takreebat.pk'),
        p_guest_count => 70, p_package_id => pg_temp.pid('Silver'),
        p_item_ids => pg_temp.items('Chicken Corn Soup', 'Dahi Baray', 'Mutton Qorma', 'Chicken Biryani',
                                    'Vegetable Jalfrezi', 'Kheer'),
        p_event_id => ev);
    PERFORM pg_temp.pay(ev, 'Advance', pg_temp.at(-40, 11), 'Cash');
    PERFORM pg_temp.pay(ev, 'Guest Confirmation', pg_temp.at(-31, 11), 'Cash');
    PERFORM pg_temp.serve(ev, 'nadia@takreebat.pk');
    PERFORM pg_temp.crew(ev, ARRAY[['Saleem Khan','Chef','3'],['Adeel Raza','Waiter','4']]);
    INSERT INTO expense (event_id, category, description, amount, expense_date, recorded_by) VALUES
      (ev, 'Ingredients', NULL,                                  62000, CURRENT_DATE - 26, cm2),
      (ev, 'Loss',        'Rice batch spoiled, cooked again',    12000, CURRENT_DATE - 25, cm2);
    PERFORM pg_temp.complete(ev, pg_temp.at(-25, 17));                    -- no rating yet: feedback reminder

    -- 7. Platinum dholki: Ali Raza's 3rd booking gets the 3 % repeat discount (~3 weeks ago)
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Raza Family Dholki',
        p_start_at => pg_temp.at(-20), p_end_at => pg_temp.at(-20, 23),
        p_client_id => pg_temp.cid('Ali Raza'), p_venue_id => pg_temp.vid('Rose Garden Lawn'),
        p_event_manager_id => pg_temp.sid('hina@takreebat.pk'),
        p_guest_count => 180, p_package_id => pg_temp.pid('Platinum'),
        p_item_ids => pg_temp.items('Chicken Corn Soup', 'Seekh Kebab', 'Chicken Tikka', 'Fruit Chaat',
                                    'Mutton Karahi', 'Mutton Biryani', 'Chicken Qorma', 'Beef Nihari', 'Daal Makhni',
                                    'Kheer', 'Shahi Tukray', 'Gulab Jamun', 'BBQ Live Counter', 'Pasta Station'),
        p_event_id => ev);
    UPDATE order_item oi SET vendor_id = v.vendor_id, vendor_cost = x.cost
    FROM (VALUES ('BBQ Live Counter', 'Lahori BBQ Masters', 38000), ('Pasta Station', 'Pasta Point', 28000)) x(item, vendor, cost)
    JOIN menu_item mi ON mi.item_name = x.item
    JOIN vendor v ON v.vendor_name = x.vendor
    WHERE oi.order_id = pg_temp.oid_of(ev) AND oi.item_id = mi.item_id;
    PERFORM pg_temp.pay(ev, 'Advance', pg_temp.at(-35, 12));
    PERFORM pg_temp.pay(ev, 'Guest Confirmation', pg_temp.at(-26, 12));
    PERFORM pg_temp.serve(ev, 'faisal@takreebat.pk');
    PERFORM pg_temp.crew(ev, ARRAY[['Imran Ali','Head Waiter','5'],['Bashir Ahmed','Chef','5'],
                                   ['Junaid Iqbal','Waiter','4'],['Rizwan Shah','Driver','4']]);
    INSERT INTO expense (event_id, category, description, amount, expense_date, recorded_by) VALUES
      (ev, 'Ingredients', 'Premium mutton and beef', 390000, CURRENT_DATE - 21, cm1),
      (ev, 'Staff Wages', NULL,                       45000, CURRENT_DATE - 20, fin);
    PERFORM pg_temp.complete(ev, pg_temp.at(-20, 22), 5::SMALLINT, 'Third event with Takreebat and the best one yet.');
    UPDATE order_item SET vendor_rating = 5 WHERE order_id = pg_temp.oid_of(ev) AND vendor_id IS NOT NULL;

    -- ===================== Cancelled =========================================

    -- 8. Engagement cancelled by the client after paying the Advance; half refunded
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Sheikh Engagement',
        p_start_at => pg_temp.at(15), p_end_at => pg_temp.at(15, 23),
        p_client_id => pg_temp.cid('Omar Sheikh'), p_venue_id => pg_temp.vid('Crystal Banquet Hall'),
        p_event_manager_id => pg_temp.sid('kamran@takreebat.pk'),
        p_guest_count => 120, p_package_id => pg_temp.pid('Silver'),
        p_item_ids => pg_temp.items('Seekh Kebab', 'Chicken Karahi', 'Gajar Halwa'),
        p_event_id => ev);
    PERFORM pg_temp.pay(ev, 'Advance', pg_temp.at(-10, 12));
    SELECT ROUND(amount * 0.5, 2) INTO refund FROM payment
    WHERE event_id = ev AND stage = 'Advance' AND status = 'Approved';
    CALL sp_cancel_event(ev, fin, refund, rid);
    PERFORM pg_temp.pay(ev, 'Refund', pg_temp.at(-3, 12));

    -- ===================== Upcoming =========================================

    -- 9. Platinum wedding in 12 days: Advance paid, menu still being chosen
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Khan-Mirza Wedding',
        p_start_at => pg_temp.at(12), p_end_at => pg_temp.at(13, 1),
        p_client_id => pg_temp.cid('Saad Khan'), p_venue_id => pg_temp.vid('Grand Marquee'),
        p_event_manager_id => pg_temp.sid('hina@takreebat.pk'),
        p_guest_count => 300, p_package_id => pg_temp.pid('Platinum'),
        p_item_ids => pg_temp.items('Chicken Corn Soup', 'Seekh Kebab', 'Chicken Tikka', 'Fruit Chaat',
                                    'Mutton Karahi', 'Mutton Biryani', 'Beef Nihari', 'Kheer', 'Shahi Tukray'),
        p_event_id => ev);
    PERFORM pg_temp.pay(ev, 'Advance', pg_temp.at(-2, 12));

    -- 10. Gold nikah in 4 days: guests confirmed (inside 5 days), Guest Confirmation due, menu due tomorrow
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Farooq Nikah',
        p_start_at => pg_temp.at(4), p_end_at => pg_temp.at(4, 23),
        p_client_id => pg_temp.cid('Sana Farooq'), p_venue_id => pg_temp.vid('Crystal Banquet Hall'),
        p_event_manager_id => pg_temp.sid('kamran@takreebat.pk'),
        p_guest_count => 150, p_package_id => pg_temp.pid('Gold'),
        p_item_ids => pg_temp.items('Chicken Corn Soup', 'Seekh Kebab', 'Dahi Baray',
                                    'Chicken Karahi', 'Chicken Biryani', 'Chicken Qorma', 'Daal Makhni', 'Kheer'),
        p_event_id => ev);
    PERFORM pg_temp.pay(ev, 'Advance', pg_temp.at(0, 10));

    -- 11. Family dinner delivered in 2 days, booked late: Advance paid, Guest Confirmation due today
    CALL sp_create_booking(p_event_type => 'Catering Only', p_event_name => 'Mirza Family Dinner',
        p_start_at => pg_temp.at(2, 20), p_end_at => pg_temp.at(2, 23),
        p_client_id => pg_temp.cid('Hassan Mirza'), p_service_address => 'House 21, Block 2, PECHS, Karachi',
        p_booking_fee => 15000, p_event_manager_id => pg_temp.sid('hina@takreebat.pk'), p_guest_count => 50,
        p_item_ids => pg_temp.items('Chicken Karahi', 'Chicken Biryani', 'Kheer'),
        p_event_id => ev);
    PERFORM pg_temp.pay(ev, 'Advance', pg_temp.at(0, 11), 'Mobile Wallet');
    UPDATE catering_order SET catering_manager_id = cm2 WHERE event_id = ev;

    -- 12. Engagement request in 25 days, waiting for an event manager
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Anwar Engagement',
        p_start_at => pg_temp.at(25), p_end_at => pg_temp.at(25, 23),
        p_client_id => pg_temp.cid('Rabia Anwar'), p_venue_id => pg_temp.vid('Terrace Hall'),
        p_guest_count => 60, p_package_id => pg_temp.pid('Silver'),
        p_item_ids => pg_temp.items('Chicken Samosa', 'Chicken Biryani'),
        p_event_id => ev);

    -- 13. Public Sufi night in 20 days, tickets selling
    CALL sp_create_booking(p_event_type => 'Public', p_event_name => 'Sufi Night under the Stars',
        p_start_at => pg_temp.at(20, 20), p_end_at => pg_temp.at(20, 23),
        p_venue_id => pg_temp.vid('Terrace Hall'), p_max_guests => 80, p_ticket_price => 2500,
        p_event_manager_id => pg_temp.sid('kamran@takreebat.pk'), p_event_id => ev);
    INSERT INTO attendee (event_id, full_name, phone, ticket_no, amount_paid, registered_at)
    SELECT ev, 'Sufi Night Guest ' || i, '0300-80' || lpad(i::TEXT, 5, '0'), 'SUF-' || lpad(i::TEXT, 4, '0'),
           CASE WHEN i <= 15 THEN 2000 ELSE 2500 END, pg_temp.at(-10 + i / 4, 15)
    FROM generate_series(1, 35) i;

    -- 14. Gold valima in 40 days: just booked, Advance requested
    CALL sp_create_booking(p_event_type => 'Private', p_event_name => 'Ali-Mehwish Valima',
        p_start_at => pg_temp.at(40), p_end_at => pg_temp.at(41, 1),
        p_client_id => pg_temp.cid('Mehwish Ali'), p_venue_id => pg_temp.vid('Rose Garden Lawn'),
        p_event_manager_id => pg_temp.sid('kamran@takreebat.pk'),
        p_guest_count => 200, p_package_id => pg_temp.pid('Gold'),
        p_item_ids => pg_temp.items('Chicken Tikka', 'Mutton Biryani', 'Gulab Jamun'),
        p_event_id => ev);

    -- Today's run of the daily job (nothing overdue in fresh data, but it is
    -- what the app does every morning).
    CALL sp_daily_job(fin, a, b, c);
END $$;

-- Remove the seed-only helpers (with a pooled connection the session, and its
-- temporary functions, can outlive this script).
DROP FUNCTION pg_temp.at(INTEGER, INTEGER), pg_temp.sid(TEXT), pg_temp.cid(TEXT), pg_temp.vid(TEXT),
              pg_temp.pid(TEXT), pg_temp.oid_of(INTEGER), pg_temp.items(TEXT[]),
              pg_temp.pay(INTEGER, TEXT, TIMESTAMP, TEXT), pg_temp.serve(INTEGER, TEXT),
              pg_temp.complete(INTEGER, TIMESTAMP, SMALLINT, TEXT), pg_temp.crew(INTEGER, TEXT[]);
