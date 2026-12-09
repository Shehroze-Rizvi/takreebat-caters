-- =============================================================================
-- 001_tables.sql — Takreebat Caters: tables, keys and row-level constraints
-- Source of truth: docs/Takreebat_Revised_Schema_ERD.pdf (sections 5–7).
--
-- 14 tables:
--   core         client, staff, venue, package, menu_item, event, catering_order, payment
--   weak         attendee, order_change, expense
--   associative  order_item, event_staff
--   lookup       vendor
--
-- Rules that need other rows (role checks, capacity, package counts, prep gate,
-- immutability, ...) are triggers T1–T13 in later migrations. Totals, buffer,
-- balances and deadlines are never stored; they are computed in views.
-- Conventions: ids SERIAL; money NUMERIC(12,2); percentages NUMERIC(5,2);
-- ratings SMALLINT 1–5; TIMESTAMP without time zone (single-city business).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- CLIENT (core) — books private events and standalone catering.
-- Walk-in / phone clients created by staff have no login (no email/password).
-- -----------------------------------------------------------------------------
CREATE TABLE client (
    client_id      SERIAL        PRIMARY KEY,
    full_name      VARCHAR(100)  NOT NULL,
    phone          VARCHAR(15)   NOT NULL,
    cnic           CHAR(15)      NOT NULL,
    address        VARCHAR(255)  NOT NULL,
    email          VARCHAR(100),
    password_hash  VARCHAR(255),
    created_at     TIMESTAMP     NOT NULL DEFAULT now(),

    CONSTRAINT uq_client_cnic       UNIQUE (cnic),
    CONSTRAINT uq_client_email      UNIQUE (email),
    CONSTRAINT chk_client_cnic      CHECK (cnic ~ '^[0-9]{5}-[0-9]{7}-[0-9]$'),
    CONSTRAINT chk_client_login     CHECK (password_hash IS NULL OR email IS NOT NULL)
);
COMMENT ON TABLE client IS 'Person or organisation that books private events or standalone catering.';


-- -----------------------------------------------------------------------------
-- STAFF (core) — everyone who works for Takreebat.
-- Managers, Finance and Admin log in; Operations crew (waiters, chefs, drivers)
-- are stored only so they can be assigned to events and rated.
-- -----------------------------------------------------------------------------
CREATE TABLE staff (
    staff_id       SERIAL        PRIMARY KEY,
    full_name      VARCHAR(100)  NOT NULL,
    phone          VARCHAR(20)   NOT NULL,
    role           VARCHAR(20)   NOT NULL,
    email          VARCHAR(100),
    password_hash  VARCHAR(255),
    is_active      BOOLEAN       NOT NULL DEFAULT TRUE,

    CONSTRAINT uq_staff_email   UNIQUE (email),
    CONSTRAINT chk_staff_role   CHECK (role IN ('Admin', 'Event Manager', 'Catering Manager', 'Finance', 'Operations')),
    CONSTRAINT chk_staff_login  CHECK (role = 'Operations' OR (email IS NOT NULL AND password_hash IS NOT NULL)),
    CONSTRAINT chk_staff_pw     CHECK (password_hash IS NULL OR email IS NOT NULL)
);
COMMENT ON TABLE staff IS 'Takreebat employees. Deactivated (is_active = false), never deleted.';


-- -----------------------------------------------------------------------------
-- VENUE (core) — hall or lawn managed by Takreebat.
-- -----------------------------------------------------------------------------
CREATE TABLE venue (
    venue_id    SERIAL         PRIMARY KEY,
    venue_name  VARCHAR(100)   NOT NULL,
    address     VARCHAR(255)   NOT NULL,
    city        VARCHAR(50)    NOT NULL,
    capacity    INTEGER        NOT NULL,
    rental_fee  NUMERIC(12,2)  NOT NULL,
    is_active   BOOLEAN        NOT NULL DEFAULT TRUE,

    CONSTRAINT uq_venue_name     UNIQUE (venue_name),
    CONSTRAINT chk_venue_cap     CHECK (capacity > 0),
    CONSTRAINT chk_venue_fee     CHECK (rental_fee >= 0)
);
COMMENT ON COLUMN venue.rental_fee IS 'Current fee; copied into event.booking_fee at booking.';


-- -----------------------------------------------------------------------------
-- VENDOR (lookup) — outside supplier, mainly for live counters.
-- -----------------------------------------------------------------------------
CREATE TABLE vendor (
    vendor_id    SERIAL        PRIMARY KEY,
    vendor_name  VARCHAR(100)  NOT NULL,
    phone        VARCHAR(20)   NOT NULL,
    speciality   VARCHAR(100)  NOT NULL,
    is_active    BOOLEAN       NOT NULL DEFAULT TRUE
);


-- -----------------------------------------------------------------------------
-- PACKAGE (core) — company menu template (Silver / Gold / Platinum).
-- A custom menu has no package (catering_order.package_id IS NULL).
-- -----------------------------------------------------------------------------
CREATE TABLE package (
    package_id          SERIAL         PRIMARY KEY,
    package_name        VARCHAR(50)    NOT NULL,
    starter_count       INTEGER        NOT NULL,
    main_count          INTEGER        NOT NULL,
    dessert_count       INTEGER        NOT NULL,
    live_counter_count  INTEGER        NOT NULL,
    price_per_item      NUMERIC(10,2)  NOT NULL,
    is_active           BOOLEAN        NOT NULL DEFAULT TRUE,

    CONSTRAINT uq_package_name    UNIQUE (package_name),
    CONSTRAINT chk_package_counts CHECK (starter_count >= 0 AND main_count >= 0
                                         AND dessert_count >= 0 AND live_counter_count >= 0),
    CONSTRAINT chk_package_food   CHECK (starter_count + main_count + dessert_count > 0),
    CONSTRAINT chk_package_price  CHECK (price_per_item > 0)
);
COMMENT ON COLUMN package.live_counter_count IS 'Maximum live counters allowed; each is charged its own flat fee.';
COMMENT ON COLUMN package.price_per_item     IS 'Per-head price of each food item; copied into catering_order.package_rate at booking.';


-- -----------------------------------------------------------------------------
-- MENU_ITEM (core) — a dish (priced per head) or a live counter (flat fee).
-- All food is halal, so there is no halal flag.
-- -----------------------------------------------------------------------------
CREATE TABLE menu_item (
    item_id         SERIAL         PRIMARY KEY,
    item_name       VARCHAR(100)   NOT NULL,
    category        VARCHAR(20)    NOT NULL,
    price_per_head  NUMERIC(10,2),
    flat_fee        NUMERIC(12,2),
    is_active       BOOLEAN        NOT NULL DEFAULT TRUE,

    CONSTRAINT uq_menu_item_name  UNIQUE (item_name),
    CONSTRAINT chk_menu_category  CHECK (category IN ('Starter', 'Main', 'Dessert', 'Live Counter')),
    CONSTRAINT chk_menu_pricing   CHECK (
        (category =  'Live Counter' AND flat_fee IS NOT NULL AND price_per_head IS NULL AND flat_fee >= 0)
     OR (category <> 'Live Counter' AND price_per_head IS NOT NULL AND flat_fee IS NULL AND price_per_head >= 0)
    )
);


-- -----------------------------------------------------------------------------
-- EVENT (core) — one job Takreebat sells or runs; one invoice, one profit line.
--
--   event_type     client_id  venue_id  service_address  max_guests  booking_fee  ticket_price
--   Private        required   required  NULL             required    required     NULL
--   Public         NULL       required  NULL             required    NULL         required
--   Catering Only  required   NULL      required         NULL        required     NULL
--
-- Deadlines are derived: menu = start_at - 72 h, guests = start_at - 5 days.
-- -----------------------------------------------------------------------------
CREATE TABLE event (
    event_id          SERIAL         PRIMARY KEY,
    event_type        VARCHAR(15)    NOT NULL,
    client_id         INTEGER        REFERENCES client (client_id),
    venue_id          INTEGER        REFERENCES venue (venue_id),
    event_manager_id  INTEGER        REFERENCES staff (staff_id),
    event_name        VARCHAR(150)   NOT NULL,
    service_address   VARCHAR(255),
    start_at          TIMESTAMP      NOT NULL,
    end_at            TIMESTAMP      NOT NULL,
    max_guests        INTEGER,
    booking_fee       NUMERIC(12,2),
    ticket_price      NUMERIC(10,2),
    discount_pct      NUMERIC(5,2)   NOT NULL DEFAULT 0,
    status            VARCHAR(12)    NOT NULL DEFAULT 'Requested',
    client_rating     SMALLINT,
    client_feedback   TEXT,
    created_at        TIMESTAMP      NOT NULL DEFAULT now(),

    CONSTRAINT chk_event_type    CHECK (event_type IN ('Private', 'Public', 'Catering Only')),
    CONSTRAINT chk_event_status  CHECK (status IN ('Requested', 'Confirmed', 'Completed', 'Cancelled')),
    CONSTRAINT chk_event_fields  CHECK (
        (event_type = 'Private'
            AND client_id IS NOT NULL AND venue_id IS NOT NULL AND service_address IS NULL
            AND max_guests IS NOT NULL AND booking_fee IS NOT NULL AND ticket_price IS NULL)
     OR (event_type = 'Public'
            AND client_id IS NULL AND venue_id IS NOT NULL AND service_address IS NULL
            AND max_guests IS NOT NULL AND booking_fee IS NULL AND ticket_price IS NOT NULL)
     OR (event_type = 'Catering Only'
            AND client_id IS NOT NULL AND venue_id IS NULL AND service_address IS NOT NULL
            AND max_guests IS NULL AND booking_fee IS NOT NULL AND ticket_price IS NULL)
    ),
    CONSTRAINT chk_event_times     CHECK (end_at > start_at),
    CONSTRAINT chk_event_guests    CHECK (max_guests IS NULL OR max_guests > 0),
    CONSTRAINT chk_event_fees      CHECK ((booking_fee IS NULL OR booking_fee >= 0)
                                      AND (ticket_price IS NULL OR ticket_price >= 0)),
    CONSTRAINT chk_event_discount  CHECK (discount_pct BETWEEN 0 AND 100
                                      AND (event_type <> 'Public' OR discount_pct = 0)),
    -- Every event past Requested (except Cancelled) needs a coordinator.
    CONSTRAINT chk_event_manager   CHECK (event_manager_id IS NOT NULL OR status IN ('Requested', 'Cancelled')),
    -- Feedback only from the client, only after the event is Completed.
    CONSTRAINT chk_event_feedback  CHECK (
        (client_rating IS NULL AND client_feedback IS NULL)
     OR (status = 'Completed' AND client_id IS NOT NULL)
    ),
    CONSTRAINT chk_event_rating    CHECK (client_rating IS NULL OR client_rating BETWEEN 1 AND 5)
);
COMMENT ON COLUMN event.booking_fee  IS 'Snapshot of the non-food charge at booking: venue fee (Private) or standalone service charge (Catering Only).';
COMMENT ON COLUMN event.discount_pct IS 'Repeat-client discount snapshotted at booking (0 for Public).';

-- Business rule 15: no double booking — one active event per venue per start date.
-- NULL venues (Catering Only) never collide.
CREATE UNIQUE INDEX uq_event_venue_date
    ON event (venue_id, CAST(start_at AS DATE))
    WHERE status <> 'Cancelled';

CREATE INDEX ix_event_client   ON event (client_id);
CREATE INDEX ix_event_manager  ON event (event_manager_id);
CREATE INDEX ix_event_start    ON event (start_at);


-- -----------------------------------------------------------------------------
-- CATERING_ORDER (core) — the food part of an event (0 or 1 per event).
-- Date, place and client come from the event; only food data lives here.
-- -----------------------------------------------------------------------------
CREATE TABLE catering_order (
    order_id             SERIAL         PRIMARY KEY,
    event_id             INTEGER        NOT NULL REFERENCES event (event_id),
    package_id           INTEGER        REFERENCES package (package_id),
    package_rate         NUMERIC(10,2),
    catering_manager_id  INTEGER        REFERENCES staff (staff_id),
    guest_count          INTEGER        NOT NULL,
    menu_confirmed_at    TIMESTAMP,
    guests_confirmed_at  TIMESTAMP,
    prep_status          VARCHAR(15)    NOT NULL DEFAULT 'Not Started',
    created_at           TIMESTAMP      NOT NULL DEFAULT now(),

    CONSTRAINT uq_order_event        UNIQUE (event_id),     -- makes EVENT : ORDER = 1 : 0..1
    CONSTRAINT chk_order_guests      CHECK (guest_count > 0),
    CONSTRAINT chk_order_package     CHECK ((package_id IS NULL) = (package_rate IS NULL)),
    CONSTRAINT chk_order_rate        CHECK (package_rate IS NULL OR package_rate > 0),
    CONSTRAINT chk_order_prep_status CHECK (prep_status IN ('Not Started', 'In Preparation', 'Served')),
    -- Preparation gate (row part): cooking needs both confirmations and a catering manager.
    -- The payment/event-status part of the gate is trigger T3.
    CONSTRAINT chk_order_prep_gate   CHECK (
        prep_status = 'Not Started'
     OR (menu_confirmed_at IS NOT NULL AND guests_confirmed_at IS NOT NULL AND catering_manager_id IS NOT NULL)
    )
);
COMMENT ON COLUMN catering_order.package_id   IS 'NULL = custom menu.';
COMMENT ON COLUMN catering_order.package_rate IS 'Snapshot of package.price_per_item at booking.';

CREATE INDEX ix_order_package  ON catering_order (package_id);
CREATE INDEX ix_order_manager  ON catering_order (catering_manager_id);


-- -----------------------------------------------------------------------------
-- ORDER_ITEM (associative) — CATERING_ORDER M:N MENU_ITEM.
-- One row per dish or live counter chosen; also records the outside vendor.
-- -----------------------------------------------------------------------------
CREATE TABLE order_item (
    order_id       INTEGER        NOT NULL REFERENCES catering_order (order_id) ON DELETE CASCADE,
    item_id        INTEGER        NOT NULL REFERENCES menu_item (item_id),
    unit_price     NUMERIC(12,2),
    vendor_id      INTEGER        REFERENCES vendor (vendor_id),
    vendor_cost    NUMERIC(12,2),
    vendor_rating  SMALLINT,

    CONSTRAINT pk_order_item          PRIMARY KEY (order_id, item_id),
    CONSTRAINT chk_item_price         CHECK (unit_price IS NULL OR unit_price >= 0),
    CONSTRAINT chk_item_vendor_cost   CHECK ((vendor_id IS NULL) = (vendor_cost IS NULL)),
    CONSTRAINT chk_item_vendor_cost_v CHECK (vendor_cost IS NULL OR vendor_cost >= 0),
    CONSTRAINT chk_item_vendor_rating CHECK (vendor_rating IS NULL
                                             OR (vendor_id IS NOT NULL AND vendor_rating BETWEEN 1 AND 5))
);
COMMENT ON COLUMN order_item.unit_price IS 'Price snapshot: per-head price (custom food) or flat fee (live counter). NULL for food lines of a package order (priced by catering_order.package_rate).';
COMMENT ON COLUMN order_item.vendor_id  IS 'Outside vendor; NULL = prepared in the in-house kitchen.';

CREATE INDEX ix_order_item_item    ON order_item (item_id);
CREATE INDEX ix_order_item_vendor  ON order_item (vendor_id);


-- -----------------------------------------------------------------------------
-- ORDER_CHANGE (weak) — history of guest-count and menu changes after booking.
-- Needed for the 15 % service charge and to know if a change was last-minute
-- (requested_at compared with the deadlines; not stored separately).
-- -----------------------------------------------------------------------------
CREATE TABLE order_change (
    change_id        SERIAL         PRIMARY KEY,
    order_id         INTEGER        NOT NULL REFERENCES catering_order (order_id),
    change_type      VARCHAR(12)    NOT NULL,
    old_guest_count  INTEGER,
    new_guest_count  INTEGER,
    description      TEXT,
    service_charge   NUMERIC(12,2)  NOT NULL DEFAULT 0,
    requested_at     TIMESTAMP      NOT NULL DEFAULT now(),

    CONSTRAINT chk_change_type    CHECK (change_type IN ('Guest Count', 'Menu')),
    CONSTRAINT chk_change_fields  CHECK (
        (change_type = 'Guest Count'
            AND old_guest_count > 0 AND new_guest_count > 0 AND old_guest_count <> new_guest_count)
     OR (change_type = 'Menu'
            AND old_guest_count IS NULL AND new_guest_count IS NULL AND service_charge = 0)
    ),
    CONSTRAINT chk_change_charge  CHECK (service_charge >= 0)
);

CREATE INDEX ix_change_order ON order_change (order_id);


-- -----------------------------------------------------------------------------
-- PAYMENT (core) — every money request/receipt between a client and Takreebat.
--   Stages: Advance (30 %), Guest Confirmation (to 80 %), Final (remainder),
--           Change Advance (30 % of a late change), Refund.
--   Status: Sent -> Submitted -> Approved | Discarded (Finance only).
-- -----------------------------------------------------------------------------
CREATE TABLE payment (
    payment_id    SERIAL         PRIMARY KEY,
    event_id      INTEGER        NOT NULL REFERENCES event (event_id),
    stage         VARCHAR(20)    NOT NULL,
    amount        NUMERIC(12,2)  NOT NULL,
    due_date      DATE           NOT NULL,
    status        VARCHAR(10)    NOT NULL DEFAULT 'Sent',
    method        VARCHAR(20),
    reference_no  VARCHAR(50),
    paid_at       TIMESTAMP,
    reviewed_by   INTEGER        REFERENCES staff (staff_id),
    reviewed_at   TIMESTAMP,
    created_at    TIMESTAMP      NOT NULL DEFAULT now(),

    CONSTRAINT chk_payment_stage   CHECK (stage IN ('Advance', 'Guest Confirmation', 'Final', 'Change Advance', 'Refund')),
    CONSTRAINT chk_payment_status  CHECK (status IN ('Sent', 'Submitted', 'Approved', 'Discarded')),
    CONSTRAINT chk_payment_method  CHECK (method IS NULL OR method IN ('Cash', 'Bank Transfer', 'Card', 'Mobile Wallet')),
    CONSTRAINT chk_payment_amount  CHECK (amount > 0),
    -- Money that is claimed or approved must say how and when it moved.
    CONSTRAINT chk_payment_paid    CHECK (status NOT IN ('Submitted', 'Approved')
                                          OR (method IS NOT NULL AND paid_at IS NOT NULL)),
    -- A reviewer exactly when Finance has decided (rule 14).
    CONSTRAINT chk_payment_review  CHECK (
        (status IN ('Approved', 'Discarded')) = (reviewed_by IS NOT NULL)
    AND (reviewed_by IS NULL) = (reviewed_at IS NULL)
    )
);

-- One live request per main stage; a Discarded one can be replaced.
-- Change Advance and Refund rows may repeat.
CREATE UNIQUE INDEX uq_payment_event_stage
    ON payment (event_id, stage)
    WHERE stage IN ('Advance', 'Guest Confirmation', 'Final') AND status <> 'Discarded';

CREATE INDEX ix_payment_event    ON payment (event_id);
CREATE INDEX ix_payment_due      ON payment (due_date) WHERE status IN ('Sent', 'Submitted');


-- -----------------------------------------------------------------------------
-- ATTENDEE (weak) — guest-list entry (Private) or sold ticket (Public).
-- Each has a QR code scanned at entry.
-- -----------------------------------------------------------------------------
CREATE TABLE attendee (
    attendee_id    SERIAL         PRIMARY KEY,
    event_id       INTEGER        NOT NULL REFERENCES event (event_id),
    full_name      VARCHAR(100)   NOT NULL,
    phone          VARCHAR(20),
    qr_code        VARCHAR(64)    NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', ''),
    ticket_no      VARCHAR(20),
    amount_paid    NUMERIC(10,2),
    registered_at  TIMESTAMP      NOT NULL DEFAULT now(),
    checked_in_at  TIMESTAMP,

    CONSTRAINT uq_attendee_qr       UNIQUE (qr_code),
    CONSTRAINT uq_attendee_ticket   UNIQUE (ticket_no),
    CONSTRAINT chk_attendee_ticket  CHECK ((ticket_no IS NULL) = (amount_paid IS NULL)),
    CONSTRAINT chk_attendee_paid    CHECK (amount_paid IS NULL OR amount_paid >= 0)
);
COMMENT ON COLUMN attendee.qr_code     IS 'Random token encoded in the QR code.';
COMMENT ON COLUMN attendee.amount_paid IS 'Price actually paid for the ticket (prices are time-dependent).';

CREATE INDEX ix_attendee_event ON attendee (event_id);


-- -----------------------------------------------------------------------------
-- EVENT_STAFF (associative) — EVENT M:N STAFF, with duty and the manager's rating.
-- -----------------------------------------------------------------------------
CREATE TABLE event_staff (
    event_id  INTEGER      NOT NULL REFERENCES event (event_id),
    staff_id  INTEGER      NOT NULL REFERENCES staff (staff_id),
    duty      VARCHAR(50)  NOT NULL,
    rating    SMALLINT,

    CONSTRAINT pk_event_staff     PRIMARY KEY (event_id, staff_id),
    CONSTRAINT chk_event_staff_r  CHECK (rating IS NULL OR rating BETWEEN 1 AND 5)
);

CREATE INDEX ix_event_staff_staff ON event_staff (staff_id);


-- -----------------------------------------------------------------------------
-- EXPENSE (weak) — every event cost other than vendor costs (those are on
-- order_item), so per-event profit includes all expenses and losses.
-- -----------------------------------------------------------------------------
CREATE TABLE expense (
    expense_id    SERIAL         PRIMARY KEY,
    event_id      INTEGER        NOT NULL REFERENCES event (event_id),
    category      VARCHAR(20)    NOT NULL,
    description   TEXT,
    amount        NUMERIC(12,2)  NOT NULL,
    expense_date  DATE           NOT NULL DEFAULT CURRENT_DATE,
    recorded_by   INTEGER        NOT NULL REFERENCES staff (staff_id),

    CONSTRAINT chk_expense_category CHECK (category IN ('Ingredients', 'Staff Wages', 'Transport', 'Equipment', 'Loss', 'Other')),
    CONSTRAINT chk_expense_amount   CHECK (amount > 0)
);

CREATE INDEX ix_expense_event ON expense (event_id);
