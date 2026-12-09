-- =============================================================================
-- 004_procedures.sql — stored procedures for the booking and payment workflow.
-- Source: revised schema doc, sections 3 (assumptions), 8.2 (payments) and 8.4.
--
--   sp_create_booking       book an event (+ catering order and dishes) with price snapshots
--   sp_request_payment      request the Advance / Guest Confirmation / Final / Refund
--   sp_submit_payment       client (or cashier) reports a payment as made        [extra]
--   sp_review_payment       Finance approves or discards; discarded claims are re-issued
--   sp_confirm_menu         client confirms the menu (deadline: 72 h before)
--   sp_confirm_guests       client confirms the guest count (deadline: 5 days before)
--   sp_change_guest_count   guest change with 15 % service charge and Change Advance
--   sp_change_menu          dish swap in one transaction, Change Advance if late
--   sp_cancel_event         cancel, discard open requests, optional refund
--   sp_daily_job            run once a day by the app: overdue cancellations,
--                           automatic guest confirmation, Guest Confirmation and Final requests
--
-- Procedures return ids through INOUT parameters, e.g.
--   CALL sp_create_booking(p_event_type => 'Private', ...);   -- returns p_event_id
-- Errors are raised with ERRCODE check_violation and CONSTRAINT = procedure name.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------

-- Repeat-client discount (assumption A6): booking number n = 1 + the client's
-- previous Completed events. n >= 5 -> 10 %, n >= 3 -> 3 %, else 0 %.
CREATE FUNCTION fn_repeat_discount(p_client_id INTEGER) RETURNS NUMERIC
LANGUAGE sql STABLE AS $$
    SELECT CASE WHEN n >= 5 THEN 10.00
                WHEN n >= 3 THEN 3.00
                ELSE 0.00 END
    FROM (SELECT 1 + COUNT(*) AS n FROM event
          WHERE client_id = p_client_id AND status = 'Completed') x;
$$;

-- Adds dishes to an order with today's price snapshot: flat fee for a live
-- counter, per-head price for a custom-menu dish, none for a package dish.
CREATE FUNCTION fn_add_order_items(p_order_id INTEGER, p_item_ids INTEGER[]) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    added INTEGER;
BEGIN
    IF cardinality(p_item_ids) = 0 THEN
        RETURN;
    END IF;
    INSERT INTO order_item (order_id, item_id, unit_price)
    SELECT co.order_id, mi.item_id,
           CASE WHEN mi.category = 'Live Counter' THEN mi.flat_fee
                WHEN co.package_id IS NOT NULL    THEN NULL
                ELSE mi.price_per_head END
    FROM catering_order co
    JOIN menu_item mi ON mi.item_id = ANY (p_item_ids) AND mi.is_active
    WHERE co.order_id = p_order_id;
    GET DIAGNOSTICS added = ROW_COUNT;
    IF added <> cardinality(p_item_ids) THEN
        RAISE EXCEPTION 'Some dishes in % do not exist or are no longer offered', p_item_ids
            USING ERRCODE = 'check_violation', CONSTRAINT = 'fn_add_order_items';
    END IF;
END $$;

-- Staff guard for procedures run on behalf of Finance.
CREATE FUNCTION fn_require_finance(p_staff_id INTEGER, p_proc TEXT) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM staff WHERE staff_id = p_staff_id AND role = 'Finance' AND is_active) THEN
        RAISE EXCEPTION 'Staff % is not active Finance staff', p_staff_id
            USING ERRCODE = 'check_violation', CONSTRAINT = p_proc;
    END IF;
END $$;


-- -----------------------------------------------------------------------------
-- sp_request_payment — creates one payment request (doc 8.2). If a live
-- (non-Discarded) request for the stage already exists, returns its id.
--   Advance             30 % of total; needs an event manager.
--                       Due: later of today and (earlier of today + 3 days, event date - 5 days).
--   Guest Confirmation  80 % of total minus everything requested so far; needs the Advance.
--                       Due: later of today and event date - 5 days.
--   Final               total minus everything requested so far. Due: event date.
--   Refund              overpaid amount only (approved paid - refunds - total).
-- Nothing is created when the amount would be 0 or less (p_payment_id stays NULL).
-- Change Advance rows are created by the change procedures, not here.
-- -----------------------------------------------------------------------------
CREATE PROCEDURE sp_request_payment(
    p_event_id    INTEGER,
    p_stage       VARCHAR,
    INOUT p_payment_id INTEGER DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE
    e        event%ROWTYPE;
    b        v_event_balance%ROWTYPE;
    amt      NUMERIC(12,2);
    due      DATE;
    pending  NUMERIC(12,2);
    gc_id    INTEGER;
BEGIN
    p_payment_id := NULL;
    SELECT * INTO e FROM event WHERE event_id = p_event_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Event % does not exist', p_event_id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_request_payment';
    END IF;
    IF e.client_id IS NULL OR e.status NOT IN ('Requested', 'Confirmed') THEN
        RAISE EXCEPTION 'Event % (% , %) cannot take payment requests', p_event_id, e.event_type, e.status
            USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_request_payment';
    END IF;
    IF p_stage NOT IN ('Advance', 'Guest Confirmation', 'Final', 'Refund') THEN
        RAISE EXCEPTION 'Stage % cannot be requested directly', p_stage
            USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_request_payment';
    END IF;

    IF p_stage <> 'Refund' THEN
        SELECT payment_id INTO p_payment_id FROM payment
        WHERE event_id = p_event_id AND stage = p_stage AND status <> 'Discarded';
        IF FOUND THEN
            RETURN;                                   -- already requested
        END IF;
    END IF;

    SELECT * INTO b FROM v_event_balance WHERE event_id = p_event_id;

    CASE p_stage
    WHEN 'Advance' THEN
        IF e.event_manager_id IS NULL THEN
            RAISE EXCEPTION 'Assign an event manager to event % before requesting the Advance', p_event_id
                USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_request_payment';
        END IF;
        amt := ROUND(b.total * 0.30, 2);
        due := GREATEST(CURRENT_DATE, LEAST(CURRENT_DATE + 3, e.start_at::DATE - 5));
    WHEN 'Guest Confirmation' THEN
        IF NOT EXISTS (SELECT 1 FROM payment WHERE event_id = p_event_id
                       AND stage = 'Advance' AND status <> 'Discarded') THEN
            RAISE EXCEPTION 'Request the Advance of event % first', p_event_id
                USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_request_payment';
        END IF;
        amt := ROUND(b.total * 0.80, 2) - b.requested;
        due := GREATEST(CURRENT_DATE, e.start_at::DATE - 5);
    WHEN 'Final' THEN
        amt := b.total - b.requested;
        due := GREATEST(CURRENT_DATE, e.start_at::DATE);
    WHEN 'Refund' THEN
        SELECT COALESCE(SUM(amount), 0) INTO pending FROM payment
        WHERE event_id = p_event_id AND stage = 'Refund' AND status IN ('Sent', 'Submitted');
        amt := b.paid - b.refunded - pending - b.total;
        due := CURRENT_DATE;
    END CASE;

    IF amt <= 0 THEN
        RETURN;                                       -- nothing to request
    END IF;

    INSERT INTO payment (event_id, stage, amount, due_date)
    VALUES (p_event_id, p_stage, amt, due)
    RETURNING payment_id INTO p_payment_id;

    -- Late booking: guests were confirmed before the Advance existed, so the
    -- Guest Confirmation is requested now (Advance + Guest Confirmation = 80 %).
    IF p_stage = 'Advance' AND EXISTS (SELECT 1 FROM catering_order
                                       WHERE event_id = p_event_id AND guests_confirmed_at IS NOT NULL) THEN
        CALL sp_request_payment(p_event_id, 'Guest Confirmation', gc_id);
    END IF;
END $$;


-- -----------------------------------------------------------------------------
-- sp_refresh_requests (internal) — keeps open requests in step with the bill:
--   the Advance is re-computed while it is still Sent and the only request;
--   a Sent Final always equals the remaining balance.
-- -----------------------------------------------------------------------------
CREATE PROCEDURE sp_refresh_requests(p_event_id INTEGER)
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE payment p
    SET amount = ROUND(b.total * 0.30, 2)
    FROM v_event_bill b
    WHERE b.event_id = p.event_id
      AND p.event_id = p_event_id AND p.stage = 'Advance' AND p.status = 'Sent'
      AND ROUND(b.total * 0.30, 2) > 0
      AND NOT EXISTS (SELECT 1 FROM payment o
                      WHERE o.event_id = p.event_id AND o.payment_id <> p.payment_id
                        AND o.stage <> 'Refund' AND o.status <> 'Discarded');

    UPDATE payment p
    SET amount = v.total - (v.requested - p.amount)
    FROM v_event_balance v
    WHERE v.event_id = p.event_id
      AND p.event_id = p_event_id AND p.stage = 'Final' AND p.status = 'Sent'
      AND v.total - (v.requested - p.amount) > 0;
END $$;


-- -----------------------------------------------------------------------------
-- sp_bill_changed (internal) — after a guest or menu change. If the change was
-- made after its deadline and the bill went up, 30 % of the increase is due
-- today as a Change Advance (assumption A5); it is credited toward the bill.
-- -----------------------------------------------------------------------------
CREATE PROCEDURE sp_bill_changed(p_event_id INTEGER, p_total_before NUMERIC, p_last_minute BOOLEAN)
LANGUAGE plpgsql AS $$
DECLARE
    e          event%ROWTYPE;
    total_now  NUMERIC(12,2);
    fee        NUMERIC(12,2);
BEGIN
    SELECT * INTO e FROM event WHERE event_id = p_event_id;
    IF e.client_id IS NULL OR e.status NOT IN ('Requested', 'Confirmed') THEN
        RETURN;
    END IF;
    SELECT total INTO total_now FROM v_event_bill WHERE event_id = p_event_id;
    fee := ROUND((total_now - p_total_before) * 0.30, 2);

    IF p_last_minute AND fee > 0
       AND EXISTS (SELECT 1 FROM payment WHERE event_id = p_event_id
                   AND stage = 'Advance' AND status <> 'Discarded') THEN
        INSERT INTO payment (event_id, stage, amount, due_date)
        VALUES (p_event_id, 'Change Advance', fee, CURRENT_DATE);
    END IF;
    CALL sp_refresh_requests(p_event_id);
END $$;


-- -----------------------------------------------------------------------------
-- sp_create_booking — books an event, optionally with catering.
--   Private        client + venue; booking_fee defaults to the venue's rental fee
--   Public         Takreebat's own ticketed event; created Confirmed (needs a manager)
--   Catering Only  client + service address + quoted standalone fee + catering
-- Snapshots: booking_fee, package_rate, dish prices, repeat-client discount.
-- Late booking (A12): inside 5 days the guest count is confirmed at booking;
-- inside 72 h the full menu must be chosen and is confirmed at booking.
-- If an event manager is given, the Advance is requested immediately.
-- -----------------------------------------------------------------------------
CREATE PROCEDURE sp_create_booking(
    p_event_type        VARCHAR,
    p_event_name        VARCHAR,
    p_start_at          TIMESTAMP,
    p_end_at            TIMESTAMP,
    p_client_id         INTEGER   DEFAULT NULL,
    p_venue_id          INTEGER   DEFAULT NULL,
    p_service_address   VARCHAR   DEFAULT NULL,
    p_max_guests        INTEGER   DEFAULT NULL,
    p_booking_fee       NUMERIC   DEFAULT NULL,
    p_ticket_price      NUMERIC   DEFAULT NULL,
    p_event_manager_id  INTEGER   DEFAULT NULL,
    p_guest_count       INTEGER   DEFAULT NULL,
    p_package_id        INTEGER   DEFAULT NULL,
    p_item_ids          INTEGER[] DEFAULT '{}',
    INOUT p_event_id    INTEGER   DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE
    fee       NUMERIC(12,2);
    rate      NUMERIC(10,2);
    v_order_id INTEGER;
    adv_id     INTEGER;
BEGIN
    IF p_event_type = 'Private' THEN
        SELECT COALESCE(p_booking_fee, rental_fee) INTO fee
        FROM venue WHERE venue_id = p_venue_id AND is_active;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Venue % does not exist or is closed', p_venue_id
                USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_create_booking';
        END IF;
    ELSIF p_event_type = 'Catering Only' THEN
        IF p_booking_fee IS NULL OR p_guest_count IS NULL THEN
            RAISE EXCEPTION 'Catering Only needs a quoted standalone charge and a guest count'
                USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_create_booking';
        END IF;
        fee := p_booking_fee;
    END IF;

    INSERT INTO event (event_type, client_id, venue_id, event_manager_id, event_name, service_address,
                       start_at, end_at, max_guests, booking_fee, ticket_price, discount_pct, status)
    VALUES (p_event_type, p_client_id, p_venue_id, p_event_manager_id, p_event_name, p_service_address,
            p_start_at, p_end_at,
            CASE WHEN p_event_type <> 'Catering Only' THEN COALESCE(p_max_guests, p_guest_count) END,
            fee,
            p_ticket_price,
            CASE WHEN p_event_type = 'Public' THEN 0 ELSE fn_repeat_discount(p_client_id) END,
            CASE WHEN p_event_type = 'Public' THEN 'Confirmed' ELSE 'Requested' END)
    RETURNING event_id INTO p_event_id;

    IF p_guest_count IS NOT NULL THEN
        IF p_package_id IS NOT NULL THEN
            SELECT price_per_item INTO rate FROM package WHERE package_id = p_package_id AND is_active;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'Package % does not exist or is retired', p_package_id
                    USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_create_booking';
            END IF;
        END IF;

        INSERT INTO catering_order (event_id, package_id, package_rate, guest_count,
                                    guests_confirmed_at, menu_confirmed_at)
        VALUES (p_event_id, p_package_id, rate, p_guest_count,
                CASE WHEN now() > p_start_at - INTERVAL '5 days'  THEN now() END,
                CASE WHEN now() > p_start_at - INTERVAL '72 hours' THEN now() END)
        RETURNING catering_order.order_id INTO v_order_id;

        PERFORM fn_add_order_items(v_order_id, p_item_ids);
    END IF;

    IF p_client_id IS NOT NULL AND p_event_manager_id IS NOT NULL THEN
        CALL sp_request_payment(p_event_id, 'Advance', adv_id);
    END IF;
END $$;


-- -----------------------------------------------------------------------------
-- sp_submit_payment — the client (or a cashier taking cash) reports that a
-- requested payment was made: Sent -> Submitted. Finance then reviews it.
-- -----------------------------------------------------------------------------
CREATE PROCEDURE sp_submit_payment(
    p_payment_id    INTEGER,
    p_method        VARCHAR,
    p_reference_no  VARCHAR   DEFAULT NULL,
    p_paid_at       TIMESTAMP DEFAULT NULL)
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE payment
    SET status = 'Submitted', method = p_method, reference_no = p_reference_no,
        paid_at = COALESCE(p_paid_at, now())
    WHERE payment_id = p_payment_id AND status = 'Sent';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment % is not waiting for payment (status must be Sent)', p_payment_id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_submit_payment';
    END IF;
END $$;


-- -----------------------------------------------------------------------------
-- sp_review_payment — Finance approves or discards a Submitted payment
-- (rule 14). Approving the Advance confirms the event (trigger T2). When a
-- claim is discarded (e.g. a bounced cheque) on an active event, the same
-- stage is re-issued as a new Sent request with a freshly computed amount.
-- -----------------------------------------------------------------------------
CREATE PROCEDURE sp_review_payment(
    p_payment_id   INTEGER,
    p_finance_id   INTEGER,
    p_approve      BOOLEAN,
    INOUT p_reissued_id INTEGER DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE
    p         payment%ROWTYPE;
    ev_status TEXT;
BEGIN
    p_reissued_id := NULL;
    PERFORM fn_require_finance(p_finance_id, 'sp_review_payment');
    SELECT * INTO p FROM payment WHERE payment_id = p_payment_id FOR UPDATE;
    IF NOT FOUND OR p.status <> 'Submitted' THEN
        RAISE EXCEPTION 'Payment % is not waiting for review (status must be Submitted)', p_payment_id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_review_payment';
    END IF;

    UPDATE payment
    SET status = CASE WHEN p_approve THEN 'Approved' ELSE 'Discarded' END,
        reviewed_by = p_finance_id, reviewed_at = now()
    WHERE payment_id = p_payment_id;

    IF NOT p_approve AND p.stage <> 'Refund' THEN
        SELECT status INTO ev_status FROM event WHERE event_id = p.event_id;
        IF ev_status IN ('Requested', 'Confirmed') THEN
            IF p.stage = 'Change Advance' THEN
                INSERT INTO payment (event_id, stage, amount, due_date)
                VALUES (p.event_id, 'Change Advance', p.amount, CURRENT_DATE)
                RETURNING payment_id INTO p_reissued_id;
            ELSE
                CALL sp_request_payment(p.event_id, p.stage, p_reissued_id);
            END IF;
        END IF;
    END IF;
END $$;


-- -----------------------------------------------------------------------------
-- sp_confirm_menu — the client confirms the menu. Trigger T9 checks at commit
-- that the dish counts match the package exactly.
-- -----------------------------------------------------------------------------
CREATE PROCEDURE sp_confirm_menu(p_order_id INTEGER)
LANGUAGE plpgsql AS $$
DECLARE
    ev INTEGER;
BEGIN
    UPDATE catering_order SET menu_confirmed_at = now()
    WHERE order_id = p_order_id AND menu_confirmed_at IS NULL
    RETURNING event_id INTO ev;
    IF ev IS NOT NULL THEN
        CALL sp_refresh_requests(ev);
    END IF;
END $$;


-- -----------------------------------------------------------------------------
-- sp_confirm_guests — the client (or the daily job at the 5-day deadline)
-- confirms the guest count; for client events the Guest Confirmation payment
-- (up to 80 %) is requested in the same transaction, once the Advance exists.
-- -----------------------------------------------------------------------------
CREATE PROCEDURE sp_confirm_guests(p_order_id INTEGER)
LANGUAGE plpgsql AS $$
DECLARE
    ev      INTEGER;
    gc_id   INTEGER;
BEGIN
    UPDATE catering_order SET guests_confirmed_at = now()
    WHERE order_id = p_order_id AND guests_confirmed_at IS NULL
    RETURNING event_id INTO ev;

    IF ev IS NOT NULL
       AND EXISTS (SELECT 1 FROM event WHERE event_id = ev AND client_id IS NOT NULL
                   AND status IN ('Requested', 'Confirmed'))
       AND EXISTS (SELECT 1 FROM payment WHERE event_id = ev
                   AND stage = 'Advance' AND status <> 'Discarded') THEN
        CALL sp_request_payment(ev, 'Guest Confirmation', gc_id);
    END IF;
END $$;


-- -----------------------------------------------------------------------------
-- sp_change_guest_count — logs the change in ORDER_CHANGE. After the count is
-- confirmed it may only increase (T6) and each added guest costs the per-head
-- rate plus a 15 % service charge (A4). max_guests is raised if needed, up to
-- the venue capacity (T7). A change after the 5-day deadline needs a Change
-- Advance of 30 % of the increase, due today.
-- -----------------------------------------------------------------------------
CREATE PROCEDURE sp_change_guest_count(p_order_id INTEGER, p_new_count INTEGER)
LANGUAGE plpgsql AS $$
DECLARE
    o       catering_order%ROWTYPE;
    e       event%ROWTYPE;
    v_before  NUMERIC(12,2);
    rate    NUMERIC(12,2);
    charge  NUMERIC(12,2) := 0;
BEGIN
    SELECT * INTO o FROM catering_order WHERE order_id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Catering order % does not exist', p_order_id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_change_guest_count';
    END IF;
    SELECT * INTO e FROM event WHERE event_id = o.event_id FOR UPDATE;
    IF e.status NOT IN ('Requested', 'Confirmed') OR o.prep_status = 'Served' THEN
        RAISE EXCEPTION 'Order % can no longer be changed (event %, food %)', p_order_id, e.status, o.prep_status
            USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_change_guest_count';
    END IF;
    IF p_new_count = o.guest_count THEN
        RETURN;
    END IF;

    SELECT total, food_rate INTO v_before, rate FROM v_event_bill WHERE event_id = e.event_id;
    IF o.guests_confirmed_at IS NOT NULL AND p_new_count > o.guest_count THEN
        charge := ROUND(0.15 * (p_new_count - o.guest_count) * rate, 2);
    END IF;

    IF e.max_guests IS NOT NULL AND p_new_count > e.max_guests THEN
        UPDATE event SET max_guests = p_new_count WHERE event_id = e.event_id;
    END IF;
    UPDATE catering_order SET guest_count = p_new_count WHERE order_id = p_order_id;
    INSERT INTO order_change (order_id, change_type, old_guest_count, new_guest_count, service_charge)
    VALUES (p_order_id, 'Guest Count', o.guest_count, p_new_count, charge);

    CALL sp_bill_changed(e.event_id, v_before, now() > e.start_at - INTERVAL '5 days');
END $$;


-- -----------------------------------------------------------------------------
-- sp_change_menu — removes and adds dishes in one transaction (package counts
-- are checked at commit, so swaps work), logs the change, and requests a
-- Change Advance if the change is after the 72-hour menu deadline and raises
-- the bill. Blocked once preparation has started (T4).
-- -----------------------------------------------------------------------------
CREATE PROCEDURE sp_change_menu(
    p_order_id     INTEGER,
    p_remove_ids   INTEGER[] DEFAULT '{}',
    p_add_ids      INTEGER[] DEFAULT '{}',
    p_description  TEXT      DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE
    o       catering_order%ROWTYPE;
    e       event%ROWTYPE;
    v_before  NUMERIC(12,2);
    note    TEXT;
BEGIN
    SELECT * INTO o FROM catering_order WHERE order_id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Catering order % does not exist', p_order_id
            USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_change_menu';
    END IF;
    SELECT * INTO e FROM event WHERE event_id = o.event_id FOR UPDATE;
    IF e.status NOT IN ('Requested', 'Confirmed') THEN
        RAISE EXCEPTION 'The menu of a % event cannot be changed', e.status
            USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_change_menu';
    END IF;
    SELECT total INTO v_before FROM v_event_bill WHERE event_id = e.event_id;

    SELECT concat_ws('; ',
             'Removed: ' || string_agg(item_name, ', ') FILTER (WHERE item_id = ANY (p_remove_ids)),
             'Added: '   || string_agg(item_name, ', ') FILTER (WHERE item_id = ANY (p_add_ids)))
    INTO note
    FROM menu_item WHERE item_id = ANY (p_remove_ids || p_add_ids);

    DELETE FROM order_item WHERE order_id = p_order_id AND item_id = ANY (p_remove_ids);
    PERFORM fn_add_order_items(p_order_id, p_add_ids);
    INSERT INTO order_change (order_id, change_type, description)
    VALUES (p_order_id, 'Menu', COALESCE(p_description, note));

    CALL sp_bill_changed(e.event_id, v_before, now() > e.start_at - INTERVAL '72 hours');
END $$;


-- -----------------------------------------------------------------------------
-- sp_cancel_event — Finance cancels an event: every open request (Sent or
-- Submitted) is discarded and not re-issued, the venue date is freed, and an
-- optional refund is requested. The refund amount is Finance's decision (A10)
-- but can never exceed the money actually received.
-- -----------------------------------------------------------------------------
CREATE PROCEDURE sp_cancel_event(
    p_event_id       INTEGER,
    p_finance_id     INTEGER,
    p_refund_amount  NUMERIC DEFAULT 0,
    INOUT p_refund_id INTEGER DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE
    e         event%ROWTYPE;
    received  NUMERIC(12,2);
BEGIN
    p_refund_id := NULL;
    PERFORM fn_require_finance(p_finance_id, 'sp_cancel_event');
    SELECT * INTO e FROM event WHERE event_id = p_event_id FOR UPDATE;
    IF NOT FOUND OR e.status NOT IN ('Requested', 'Confirmed') THEN
        RAISE EXCEPTION 'Event % cannot be cancelled (status %)', p_event_id, e.status
            USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_cancel_event';
    END IF;

    UPDATE payment SET status = 'Discarded', reviewed_by = p_finance_id, reviewed_at = now()
    WHERE event_id = p_event_id AND status IN ('Sent', 'Submitted');
    UPDATE event SET status = 'Cancelled' WHERE event_id = p_event_id;

    IF COALESCE(p_refund_amount, 0) > 0 THEN
        SELECT paid - refunded INTO received FROM v_event_balance WHERE event_id = p_event_id;
        IF p_refund_amount > received THEN
            RAISE EXCEPTION 'Refund % is more than the % actually received', p_refund_amount, received
                USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_cancel_event';
        END IF;
        INSERT INTO payment (event_id, stage, amount, due_date)
        VALUES (p_event_id, 'Refund', p_refund_amount, CURRENT_DATE)
        RETURNING payment_id INTO p_refund_id;
    END IF;
END $$;


-- -----------------------------------------------------------------------------
-- sp_daily_job — run once a day by the application (as a Finance account,
-- because cancelling discards payment requests). Triggers cannot react to the
-- passing of time, so time-based rules live here:
--   1. cancel Requested events whose Advance is overdue (or that have already
--      started without being confirmed) and free the venue;
--   2. auto-confirm guest counts at the 5-day deadline (A11), which requests
--      the Guest Confirmation payment;
--   3. request the Guest Confirmation for confirmed events without catering at
--      the 5-day deadline;
--   4. request the Final payment on the event day.
-- Reminders themselves are listed by the view v_due_reminders (next migration).
-- -----------------------------------------------------------------------------
CREATE PROCEDURE sp_daily_job(
    p_finance_id              INTEGER,
    INOUT p_cancelled         INTEGER DEFAULT 0,
    INOUT p_guests_confirmed  INTEGER DEFAULT 0,
    INOUT p_payments_requested INTEGER DEFAULT 0)
LANGUAGE plpgsql AS $$
DECLARE
    r     RECORD;
    v_id  INTEGER;
BEGIN
    p_cancelled := 0;
    p_guests_confirmed := 0;
    p_payments_requested := 0;
    PERFORM fn_require_finance(p_finance_id, 'sp_daily_job');

    -- 1. overdue Requested events
    FOR r IN
        SELECT e.event_id FROM event e
        WHERE e.status = 'Requested'
          AND (e.start_at <= now()
               OR EXISTS (SELECT 1 FROM payment p WHERE p.event_id = e.event_id AND p.stage = 'Advance'
                          AND p.status = 'Sent' AND p.due_date < CURRENT_DATE))
    LOOP
        CALL sp_cancel_event(r.event_id, p_finance_id, 0, v_id);
        p_cancelled := p_cancelled + 1;
    END LOOP;

    -- 2. guest counts at the 5-day deadline
    FOR r IN
        SELECT co.order_id FROM catering_order co JOIN event e ON e.event_id = co.event_id
        WHERE e.status = 'Confirmed' AND co.guests_confirmed_at IS NULL
          AND now() >= e.start_at - INTERVAL '5 days'
    LOOP
        CALL sp_confirm_guests(r.order_id);
        p_guests_confirmed := p_guests_confirmed + 1;
    END LOOP;

    -- 3. Guest Confirmation for client events without catering
    FOR r IN
        SELECT e.event_id FROM event e
        WHERE e.status = 'Confirmed' AND e.client_id IS NOT NULL
          AND now() >= e.start_at - INTERVAL '5 days'
          AND NOT EXISTS (SELECT 1 FROM catering_order co WHERE co.event_id = e.event_id)
          AND NOT EXISTS (SELECT 1 FROM payment p WHERE p.event_id = e.event_id
                          AND p.stage = 'Guest Confirmation' AND p.status <> 'Discarded')
    LOOP
        CALL sp_request_payment(r.event_id, 'Guest Confirmation', v_id);
        IF v_id IS NOT NULL THEN p_payments_requested := p_payments_requested + 1; END IF;
    END LOOP;

    -- 4. Final payment on the event day
    FOR r IN
        SELECT e.event_id FROM event e
        WHERE e.status = 'Confirmed' AND e.client_id IS NOT NULL
          AND e.start_at::DATE <= CURRENT_DATE
          AND NOT EXISTS (SELECT 1 FROM payment p WHERE p.event_id = e.event_id
                          AND p.stage = 'Final' AND p.status <> 'Discarded')
    LOOP
        CALL sp_request_payment(r.event_id, 'Final', v_id);
        IF v_id IS NOT NULL THEN p_payments_requested := p_payments_requested + 1; END IF;
    END LOOP;
END $$;
