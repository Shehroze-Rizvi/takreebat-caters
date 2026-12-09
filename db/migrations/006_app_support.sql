-- =============================================================================
-- 006_app_support.sql — what the website needs on top of the design.
--
--   * pgcrypto: crypt()/gen_salt() hash and check passwords inside PostgreSQL
--     (bcrypt), so the app never handles password hashes itself.
--   * Time zone Asia/Karachi for the database: the business runs in Pakistan,
--     timestamps are stored without a time zone (doc 5), and every deadline
--     check uses now(). Without this, now() is UTC and deadlines are 5 h off.
--   * sp_accept_request / sp_decline_request: the event manager's actions on a
--     new booking request (screen 13B).
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
    EXECUTE format('ALTER DATABASE %I SET timezone TO %L', current_database(), 'Asia/Karachi');
END $$;
SET timezone TO 'Asia/Karachi';   -- this session too


-- -----------------------------------------------------------------------------
-- sp_accept_request — an event manager takes a Requested booking: becomes its
-- event manager, optionally adjusts the quoted booking fee (e.g. the
-- standalone charge of a Catering Only event), and the Advance (30 %) is
-- requested from the client. The booking is Confirmed later, when Finance
-- approves that Advance (trigger T2).
-- -----------------------------------------------------------------------------
CREATE PROCEDURE sp_accept_request(
    p_event_id     INTEGER,
    p_manager_id   INTEGER,
    p_booking_fee  NUMERIC DEFAULT NULL,
    INOUT p_advance_id INTEGER DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE
    e event%ROWTYPE;
BEGIN
    SELECT * INTO e FROM event WHERE event_id = p_event_id FOR UPDATE;
    IF NOT FOUND OR e.status <> 'Requested' THEN
        RAISE EXCEPTION 'Only a Requested booking can be accepted'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_accept_request';
    END IF;
    IF e.event_manager_id IS NOT NULL AND e.event_manager_id <> p_manager_id THEN
        RAISE EXCEPTION 'This booking is already handled by another event manager'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_accept_request';
    END IF;

    UPDATE event
    SET event_manager_id = p_manager_id,                       -- T1 checks the role
        booking_fee = COALESCE(p_booking_fee, booking_fee)
    WHERE event_id = p_event_id;

    CALL sp_refresh_requests(p_event_id);
    CALL sp_request_payment(p_event_id, 'Advance', p_advance_id);
END $$;


-- -----------------------------------------------------------------------------
-- sp_decline_request — an event manager turns down a Requested booking before
-- anything has been asked of the client (no live payment requests). Once a
-- payment exists, cancelling is Finance's job (sp_cancel_event).
-- -----------------------------------------------------------------------------
CREATE PROCEDURE sp_decline_request(p_event_id INTEGER, p_manager_id INTEGER)
LANGUAGE plpgsql AS $$
DECLARE
    e event%ROWTYPE;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM staff WHERE staff_id = p_manager_id
                   AND role = 'Event Manager' AND is_active) THEN
        RAISE EXCEPTION 'Only an active event manager can decline a request'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_decline_request';
    END IF;
    SELECT * INTO e FROM event WHERE event_id = p_event_id FOR UPDATE;
    IF NOT FOUND OR e.status <> 'Requested' THEN
        RAISE EXCEPTION 'Only a Requested booking can be declined'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_decline_request';
    END IF;
    IF EXISTS (SELECT 1 FROM payment WHERE event_id = p_event_id AND status <> 'Discarded') THEN
        RAISE EXCEPTION 'A payment has already been requested for this booking; ask Finance to cancel it'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'sp_decline_request';
    END IF;
    UPDATE event SET status = 'Cancelled' WHERE event_id = p_event_id;
END $$;
