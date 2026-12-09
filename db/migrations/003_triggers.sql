-- =============================================================================
-- 003_triggers.sql — business rules that need other rows (triggers T1–T13).
-- Source: revised schema doc, sections 6–8 (8.3 lifecycles, 8.4 trigger list).
--
-- Every error is raised with ERRCODE check_violation and CONSTRAINT set to the
-- trigger's name, so the app (and the tests) can tell which rule was broken.
--
--   T1  trg_staff_role               manager / reviewer / recorder has the right role and is active
--   T2  trg_advance_confirms_event   approved Advance confirms a Requested event
--   T3  trg_prep_gate                no cooking before the event is confirmed and paid up
--   T4  trg_menu_lock                menu and package frozen once preparation starts
--   T5  trg_payment_immutable        payment status flow; Approved rows never change
--   T6  trg_guest_count_up_only      confirmed guest count may only increase
--   T7  trg_capacity                 max_guests <= venue capacity; guests/attendees <= max_guests
--   T8  trg_attendee_rules           tickets only for Public, guest list only for Private
--   T9  trg_package_counts           dish counts match the package (deferred)
--   T10 trg_unit_price_rule          price snapshot present exactly where it should be (deferred)
--   T11 trg_event_completion         event status flow; Completed only when over and paid
--   T12 trg_payment_client_only      payments only for events with a client
--   T13 trg_catering_only_has_order  a Catering Only event must have a catering order (deferred)
--
-- Deferred triggers are checked at COMMIT, so a procedure can e.g. swap two
-- dishes or insert an event and its order in one transaction.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- T1 trg_staff_role
-- A staff column must point to an ACTIVE staff member with one of the allowed
-- roles. Checked only when the value is set or changed, so the history of
-- staff who later leave stays valid.
--   TG_ARGV[0]   = column name,  TG_ARGV[1..] = allowed roles (none = any role)
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_staff_role() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    col    TEXT    := TG_ARGV[0];
    roles  TEXT[]  := TG_ARGV[1:];
    new_id INTEGER := (to_jsonb(NEW) ->> col)::INTEGER;
    s      staff%ROWTYPE;
BEGIN
    IF new_id IS NULL THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' AND (to_jsonb(OLD) ->> col)::INTEGER IS NOT DISTINCT FROM new_id THEN
        RETURN NEW;
    END IF;

    SELECT * INTO s FROM staff WHERE staff_id = new_id;
    IF NOT FOUND THEN
        RETURN NEW;                       -- the foreign key reports a missing staff member
    END IF;

    IF NOT s.is_active THEN
        RAISE EXCEPTION '% (staff %) is inactive and cannot be assigned', s.full_name, s.staff_id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_staff_role';
    END IF;
    IF cardinality(roles) > 0 AND NOT (s.role = ANY (roles)) THEN
        RAISE EXCEPTION '%.% must be a % (staff % is a %)',
            TG_TABLE_NAME, col, array_to_string(roles, ' or '), s.staff_id, s.role
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_staff_role';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_staff_role BEFORE INSERT OR UPDATE OF event_manager_id ON event
    FOR EACH ROW EXECUTE FUNCTION fn_staff_role('event_manager_id', 'Event Manager');
CREATE TRIGGER trg_staff_role BEFORE INSERT OR UPDATE OF catering_manager_id ON catering_order
    FOR EACH ROW EXECUTE FUNCTION fn_staff_role('catering_manager_id', 'Catering Manager');
CREATE TRIGGER trg_staff_role BEFORE INSERT OR UPDATE OF reviewed_by ON payment
    FOR EACH ROW EXECUTE FUNCTION fn_staff_role('reviewed_by', 'Finance');
CREATE TRIGGER trg_staff_role BEFORE INSERT OR UPDATE OF recorded_by ON expense
    FOR EACH ROW EXECUTE FUNCTION fn_staff_role('recorded_by', 'Finance', 'Catering Manager');
CREATE TRIGGER trg_staff_role BEFORE INSERT OR UPDATE OF staff_id ON event_staff
    FOR EACH ROW EXECUTE FUNCTION fn_staff_role('staff_id');


-- -----------------------------------------------------------------------------
-- T2 trg_advance_confirms_event
-- When Finance approves the Advance, a Requested event becomes Confirmed.
-- (T11 checks the transition; the CHECK requires an event manager.)
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_advance_confirms_event() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.stage = 'Advance' AND NEW.status = 'Approved'
       AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'Approved') THEN
        UPDATE event SET status = 'Confirmed'
        WHERE event_id = NEW.event_id AND status = 'Requested';
    END IF;
    RETURN NULL;
END $$;

CREATE TRIGGER trg_advance_confirms_event AFTER INSERT OR UPDATE OF status ON payment
    FOR EACH ROW EXECUTE FUNCTION fn_advance_confirms_event();


-- -----------------------------------------------------------------------------
-- T3 trg_prep_gate — directly prevents "food prepared before the order is
-- confirmed". prep_status only moves forward: Not Started -> In Preparation
-- -> Served. Starting needs a Confirmed event and no unpaid (Sent/Submitted)
-- Advance, Guest Confirmation or Change Advance. The confirmations and the
-- catering manager are the CHECK chk_order_prep_gate.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_prep_gate() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    ev_status TEXT;
    unpaid    TEXT;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.prep_status <> 'Not Started' THEN
            RAISE EXCEPTION 'A new catering order must start as Not Started'
                USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_prep_gate';
        END IF;
        RETURN NEW;
    END IF;

    IF NEW.prep_status = OLD.prep_status THEN
        RETURN NEW;
    END IF;
    IF NOT ((OLD.prep_status = 'Not Started'    AND NEW.prep_status = 'In Preparation')
         OR (OLD.prep_status = 'In Preparation' AND NEW.prep_status = 'Served')) THEN
        RAISE EXCEPTION 'Preparation cannot go from % to %', OLD.prep_status, NEW.prep_status
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_prep_gate';
    END IF;

    IF NEW.prep_status = 'In Preparation' THEN
        IF NEW.menu_confirmed_at IS NULL OR NEW.guests_confirmed_at IS NULL
           OR NEW.catering_manager_id IS NULL THEN
            RETURN NEW;                   -- CHECK chk_order_prep_gate reports this
        END IF;

        SELECT status INTO ev_status FROM event WHERE event_id = NEW.event_id;
        IF ev_status <> 'Confirmed' THEN
            RAISE EXCEPTION 'Preparation cannot start: event % is %, not Confirmed', NEW.event_id, ev_status
                USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_prep_gate';
        END IF;

        SELECT string_agg(stage || ' (' || status || ')', ', ') INTO unpaid
        FROM payment
        WHERE event_id = NEW.event_id
          AND stage  IN ('Advance', 'Guest Confirmation', 'Change Advance')
          AND status IN ('Sent', 'Submitted');
        IF unpaid IS NOT NULL THEN
            RAISE EXCEPTION 'Preparation cannot start: payments not yet approved: %', unpaid
                USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_prep_gate';
        END IF;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_prep_gate BEFORE INSERT OR UPDATE OF prep_status ON catering_order
    FOR EACH ROW EXECUTE FUNCTION fn_prep_gate();


-- -----------------------------------------------------------------------------
-- T4 trg_menu_lock — once preparation has started, no dish may be added,
-- removed or changed and the package may not change. The event manager may
-- still rate the vendor (vendor_rating) afterwards.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_menu_lock_items() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    locked BOOLEAN;
BEGIN
    IF TG_OP = 'UPDATE'
       AND (NEW.order_id, NEW.item_id, NEW.unit_price, NEW.vendor_id, NEW.vendor_cost)
           IS NOT DISTINCT FROM (OLD.order_id, OLD.item_id, OLD.unit_price, OLD.vendor_id, OLD.vendor_cost) THEN
        RETURN NEW;                       -- only the vendor rating changed
    END IF;

    SELECT bool_or(prep_status <> 'Not Started') INTO locked
    FROM catering_order
    WHERE order_id IN (CASE WHEN TG_OP <> 'INSERT' THEN OLD.order_id END,
                       CASE WHEN TG_OP <> 'DELETE' THEN NEW.order_id END);
    IF locked THEN
        RAISE EXCEPTION 'The menu is locked: preparation has already started'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_menu_lock';
    END IF;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE TRIGGER trg_menu_lock BEFORE INSERT OR UPDATE OR DELETE ON order_item
    FOR EACH ROW EXECUTE FUNCTION fn_menu_lock_items();

CREATE FUNCTION fn_menu_lock_package() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.prep_status <> 'Not Started'
       AND (NEW.package_id, NEW.package_rate) IS DISTINCT FROM (OLD.package_id, OLD.package_rate) THEN
        RAISE EXCEPTION 'The package is locked: preparation has already started'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_menu_lock';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_menu_lock BEFORE UPDATE OF package_id, package_rate ON catering_order
    FOR EACH ROW EXECUTE FUNCTION fn_menu_lock_package();


-- -----------------------------------------------------------------------------
-- T5 trg_payment_immutable — payment status flow (doc 8.3):
--   Sent -> Submitted -> Approved | Discarded;  Sent -> Discarded (clean-up).
-- Approved and Discarded rows are final. Approved rows can never be deleted
-- (corrections are Refund rows). The amount may change only while Sent
-- (the Advance is re-computed until the menu is final); event and stage never.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_payment_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.status = 'Approved' THEN
            RAISE EXCEPTION 'Approved payment % cannot be deleted; record a Refund instead', OLD.payment_id
                USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_payment_immutable';
        END IF;
        RETURN OLD;
    END IF;

    IF OLD.status IN ('Approved', 'Discarded') THEN
        RAISE EXCEPTION '% payment % cannot be changed', OLD.status, OLD.payment_id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_payment_immutable';
    END IF;
    IF (NEW.event_id, NEW.stage) IS DISTINCT FROM (OLD.event_id, OLD.stage)
       OR (OLD.status <> 'Sent' AND NEW.amount IS DISTINCT FROM OLD.amount) THEN
        RAISE EXCEPTION 'Payment % : event and stage never change, amount only while Sent', OLD.payment_id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_payment_immutable';
    END IF;
    IF NEW.status <> OLD.status
       AND NOT ((OLD.status = 'Sent'      AND NEW.status IN ('Submitted', 'Discarded'))
             OR (OLD.status = 'Submitted' AND NEW.status IN ('Approved',  'Discarded'))) THEN
        RAISE EXCEPTION 'Payment % cannot go from % to %', OLD.payment_id, OLD.status, NEW.status
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_payment_immutable';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_payment_immutable BEFORE UPDATE OR DELETE ON payment
    FOR EACH ROW EXECUTE FUNCTION fn_payment_immutable();


-- -----------------------------------------------------------------------------
-- T6 trg_guest_count_up_only — after the guest count is confirmed it may only
-- increase (assumption A9) and the confirmation cannot be withdrawn.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_guest_count_up_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.guests_confirmed_at IS NOT NULL THEN
        IF NEW.guests_confirmed_at IS NULL THEN
            RAISE EXCEPTION 'The guest count of order % is already confirmed', OLD.order_id
                USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_guest_count_up_only';
        END IF;
        IF NEW.guest_count < OLD.guest_count THEN
            RAISE EXCEPTION 'Confirmed guest count can only increase (% -> %)', OLD.guest_count, NEW.guest_count
                USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_guest_count_up_only';
        END IF;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_guest_count_up_only BEFORE UPDATE OF guest_count, guests_confirmed_at ON catering_order
    FOR EACH ROW EXECUTE FUNCTION fn_guest_count_up_only();


-- -----------------------------------------------------------------------------
-- T7 trg_capacity
--   event:          max_guests <= venue capacity; cannot drop below the
--                   catering guest count or the attendees already registered
--   catering_order: guest_count <= event max_guests (venue events)
--   attendee:       attendees <= event max_guests; the event row is locked so
--                   two simultaneous ticket sales cannot both take the last seat
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_capacity_event() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    cap   INTEGER;
    taken INTEGER;
BEGIN
    IF NEW.max_guests IS NULL THEN
        RETURN NEW;
    END IF;
    SELECT capacity INTO cap FROM venue WHERE venue_id = NEW.venue_id;
    IF NEW.max_guests > cap THEN
        RAISE EXCEPTION 'max_guests % exceeds the venue capacity of %', NEW.max_guests, cap
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_capacity';
    END IF;
    IF TG_OP = 'UPDATE' THEN
        SELECT GREATEST(
                 (SELECT COALESCE(MAX(guest_count), 0) FROM catering_order WHERE event_id = NEW.event_id),
                 (SELECT COUNT(*) FROM attendee WHERE event_id = NEW.event_id))
        INTO taken;
        IF NEW.max_guests < taken THEN
            RAISE EXCEPTION 'max_guests % is below the % guests already booked', NEW.max_guests, taken
                USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_capacity';
        END IF;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_capacity BEFORE INSERT OR UPDATE OF max_guests, venue_id ON event
    FOR EACH ROW EXECUTE FUNCTION fn_capacity_event();

CREATE FUNCTION fn_capacity_order() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    max_g INTEGER;
BEGIN
    SELECT max_guests INTO max_g FROM event WHERE event_id = NEW.event_id;
    IF NEW.guest_count > max_g THEN
        RAISE EXCEPTION 'guest_count % exceeds the event limit of % (raise max_guests first)', NEW.guest_count, max_g
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_capacity';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_capacity BEFORE INSERT OR UPDATE OF guest_count, event_id ON catering_order
    FOR EACH ROW EXECUTE FUNCTION fn_capacity_order();

CREATE FUNCTION fn_capacity_attendee() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    max_g INTEGER;
    n     INTEGER;
BEGIN
    SELECT max_guests INTO max_g FROM event WHERE event_id = NEW.event_id FOR UPDATE;
    SELECT COUNT(*) INTO n FROM attendee
    WHERE event_id = NEW.event_id
      AND (TG_OP = 'INSERT' OR attendee_id <> NEW.attendee_id);
    IF n >= max_g THEN
        RAISE EXCEPTION 'Event % is full (% of % places taken)', NEW.event_id, n, max_g
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_capacity';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_capacity BEFORE INSERT OR UPDATE OF event_id ON attendee
    FOR EACH ROW EXECUTE FUNCTION fn_capacity_attendee();


-- -----------------------------------------------------------------------------
-- T8 trg_attendee_rules — Public events sell tickets (ticket_no required);
-- Private events keep a guest list (no ticket_no); Catering Only events have
-- no attendees. New attendees only for an active event that is not over.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_attendee_rules() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    e event%ROWTYPE;
BEGIN
    SELECT * INTO e FROM event WHERE event_id = NEW.event_id;
    IF NOT FOUND THEN
        RETURN NEW;                       -- the foreign key reports it
    END IF;

    IF e.event_type = 'Catering Only' THEN
        RAISE EXCEPTION 'Catering Only events have no attendees'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_attendee_rules';
    END IF;
    IF e.event_type = 'Public' AND NEW.ticket_no IS NULL THEN
        RAISE EXCEPTION 'Attendees of a Public event need a ticket'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_attendee_rules';
    END IF;
    IF e.event_type = 'Private' AND NEW.ticket_no IS NOT NULL THEN
        RAISE EXCEPTION 'Private events use a guest list, not tickets'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_attendee_rules';
    END IF;
    IF (TG_OP = 'INSERT' OR NEW.event_id <> OLD.event_id)
       AND (e.status IN ('Cancelled', 'Completed') OR e.end_at <= now()) THEN
        RAISE EXCEPTION 'Event % is % or already over; no new attendees', e.event_id, e.status
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_attendee_rules';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_attendee_rules BEFORE INSERT OR UPDATE OF event_id, ticket_no ON attendee
    FOR EACH ROW EXECUTE FUNCTION fn_attendee_rules();


-- -----------------------------------------------------------------------------
-- T9 trg_package_counts (deferred) — for a package order, the dishes chosen
-- per category never exceed the package; when the menu is confirmed,
-- starters / mains / desserts must equal the package exactly. Live counters
-- may be fewer than allowed. A confirmed custom menu needs at least one dish.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_assert_package_counts(p_order_id INTEGER) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    o   RECORD;
    s   INTEGER;  m INTEGER;  d INTEGER;  lc INTEGER;
BEGIN
    SELECT co.order_id, co.package_id, co.menu_confirmed_at,
           p.package_name, p.starter_count, p.main_count, p.dessert_count, p.live_counter_count
    INTO o
    FROM catering_order co
    LEFT JOIN package p ON p.package_id = co.package_id
    WHERE co.order_id = p_order_id;
    IF NOT FOUND THEN
        RETURN;
    END IF;

    SELECT COUNT(*) FILTER (WHERE mi.category = 'Starter'),
           COUNT(*) FILTER (WHERE mi.category = 'Main'),
           COUNT(*) FILTER (WHERE mi.category = 'Dessert'),
           COUNT(*) FILTER (WHERE mi.category = 'Live Counter')
    INTO s, m, d, lc
    FROM order_item oi JOIN menu_item mi ON mi.item_id = oi.item_id
    WHERE oi.order_id = p_order_id;

    IF o.package_id IS NOT NULL THEN
        IF s > o.starter_count OR m > o.main_count OR d > o.dessert_count OR lc > o.live_counter_count THEN
            RAISE EXCEPTION 'Order % has % starters, % mains, % desserts, % live counters; % allows at most %, %, %, %',
                p_order_id, s, m, d, lc, o.package_name,
                o.starter_count, o.main_count, o.dessert_count, o.live_counter_count
                USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_package_counts';
        END IF;
        IF o.menu_confirmed_at IS NOT NULL
           AND (s <> o.starter_count OR m <> o.main_count OR d <> o.dessert_count) THEN
            RAISE EXCEPTION 'Confirmed menu of order % must have exactly % starters, % mains, % desserts (has %, %, %)',
                p_order_id, o.starter_count, o.main_count, o.dessert_count, s, m, d
                USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_package_counts';
        END IF;
    ELSIF o.menu_confirmed_at IS NOT NULL AND s + m + d = 0 THEN
        RAISE EXCEPTION 'Confirmed custom menu of order % has no dishes', p_order_id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_package_counts';
    END IF;
END $$;

CREATE FUNCTION fn_package_counts() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP <> 'INSERT' THEN
        PERFORM fn_assert_package_counts(OLD.order_id);
    END IF;
    IF TG_OP <> 'DELETE' THEN
        PERFORM fn_assert_package_counts(NEW.order_id);
    END IF;
    RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER trg_package_counts AFTER INSERT OR UPDATE OR DELETE ON order_item
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION fn_package_counts();
CREATE CONSTRAINT TRIGGER trg_package_counts AFTER INSERT OR UPDATE OF package_id, menu_confirmed_at ON catering_order
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION fn_package_counts();


-- -----------------------------------------------------------------------------
-- T10 trg_unit_price_rule (deferred) — order_item.unit_price is NULL exactly
-- for the food lines of a package order (they are priced by package_rate).
-- Live counters (flat fee) and custom-menu dishes (per head) carry a price.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_assert_unit_prices(p_order_id INTEGER) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    bad TEXT;
BEGIN
    SELECT string_agg(mi.item_name, ', ') INTO bad
    FROM catering_order co
    JOIN order_item oi ON oi.order_id = co.order_id
    JOIN menu_item  mi ON mi.item_id  = oi.item_id
    WHERE co.order_id = p_order_id
      AND (oi.unit_price IS NULL) <> (co.package_id IS NOT NULL AND mi.category <> 'Live Counter');
    IF bad IS NOT NULL THEN
        RAISE EXCEPTION 'Order %: wrong price snapshot on % (package dishes have no unit price; live counters and custom dishes need one)',
            p_order_id, bad
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_unit_price_rule';
    END IF;
END $$;

CREATE FUNCTION fn_unit_price_rule() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    PERFORM fn_assert_unit_prices(NEW.order_id);
    RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER trg_unit_price_rule AFTER INSERT OR UPDATE ON order_item
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION fn_unit_price_rule();
CREATE CONSTRAINT TRIGGER trg_unit_price_rule AFTER UPDATE OF package_id ON catering_order
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION fn_unit_price_rule();


-- -----------------------------------------------------------------------------
-- T11 trg_event_completion — event status lifecycle (doc 8.3):
--   created as Requested (Public events may be created Confirmed)
--   Requested -> Confirmed   client events: only once the Advance is Approved
--   Confirmed -> Completed   only after end_at, and for client events only when
--                            the approved balance is <= 0
--   Requested | Confirmed -> Cancelled
--   Completed and Cancelled are final.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_event_completion() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    owed NUMERIC;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NOT (NEW.status = 'Requested' OR (NEW.status = 'Confirmed' AND NEW.event_type = 'Public')) THEN
            RAISE EXCEPTION 'A new % event must start as Requested%', NEW.event_type,
                CASE WHEN NEW.event_type = 'Public' THEN ' or Confirmed' ELSE '' END
                USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_event_completion';
        END IF;
        RETURN NEW;
    END IF;

    IF NEW.status = OLD.status THEN
        RETURN NEW;
    END IF;

    IF OLD.status = 'Requested' AND NEW.status = 'Confirmed' THEN
        IF NEW.client_id IS NOT NULL AND NOT EXISTS (
               SELECT 1 FROM payment
               WHERE event_id = NEW.event_id AND stage = 'Advance' AND status = 'Approved') THEN
            RAISE EXCEPTION 'Event % can be Confirmed only after its Advance is approved', NEW.event_id
                USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_event_completion';
        END IF;

    ELSIF OLD.status = 'Confirmed' AND NEW.status = 'Completed' THEN
        IF now() < NEW.end_at THEN
            RAISE EXCEPTION 'Event % ends at %; it cannot be Completed before then', NEW.event_id, NEW.end_at
                USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_event_completion';
        END IF;
        IF NEW.client_id IS NOT NULL THEN
            SELECT balance INTO owed FROM v_event_balance WHERE event_id = NEW.event_id;
            IF owed > 0 THEN
                RAISE EXCEPTION 'Event % still has % outstanding; it cannot be Completed', NEW.event_id, owed
                    USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_event_completion';
            END IF;
        END IF;

    ELSIF NOT (OLD.status IN ('Requested', 'Confirmed') AND NEW.status = 'Cancelled') THEN
        RAISE EXCEPTION 'Event % cannot go from % to %', NEW.event_id, OLD.status, NEW.status
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_event_completion';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_event_completion BEFORE INSERT OR UPDATE OF status ON event
    FOR EACH ROW EXECUTE FUNCTION fn_event_completion();


-- -----------------------------------------------------------------------------
-- T12 trg_payment_client_only — payment rows exist only for events with a
-- client. Public events are Takreebat's own and take no client payments.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_payment_client_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM event WHERE event_id = NEW.event_id AND client_id IS NULL) THEN
        RAISE EXCEPTION 'Event % has no client, so it takes no payments', NEW.event_id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_payment_client_only';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_payment_client_only BEFORE INSERT OR UPDATE OF event_id ON payment
    FOR EACH ROW EXECUTE FUNCTION fn_payment_client_only();


-- -----------------------------------------------------------------------------
-- T13 trg_catering_only_has_order (deferred) — a Catering Only event is food
-- delivered to the client, so it must have its catering order. Deferred so the
-- booking procedure can insert the event and then its order.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_assert_catering_only_order(p_event_id INTEGER) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM event e
               WHERE e.event_id = p_event_id
                 AND e.event_type = 'Catering Only'
                 AND NOT EXISTS (SELECT 1 FROM catering_order co WHERE co.event_id = e.event_id)) THEN
        RAISE EXCEPTION 'Catering Only event % must have a catering order', p_event_id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'trg_catering_only_has_order';
    END IF;
END $$;

CREATE FUNCTION fn_catering_only_has_order() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME = 'event' THEN
        PERFORM fn_assert_catering_only_order(NEW.event_id);
    ELSE
        PERFORM fn_assert_catering_only_order(OLD.event_id);   -- order deleted or moved away
    END IF;
    RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER trg_catering_only_has_order AFTER INSERT OR UPDATE OF event_type ON event
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION fn_catering_only_has_order();
CREATE CONSTRAINT TRIGGER trg_catering_only_has_order AFTER DELETE OR UPDATE OF event_id ON catering_order
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION fn_catering_only_has_order();
