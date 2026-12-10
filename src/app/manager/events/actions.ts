"use server";

import { query, transaction } from "@/lib/db";
import { attempt } from "@/lib/errors";
import { back, goWith, num, str } from "@/lib/flash";
import type { FormState } from "@/lib/form-state";
import { requireRole } from "@/lib/session";
import { endTimestamp } from "./data";

const TYPES = ["Private", "Public", "Catering Only"];
const okTime = (t: string) => /^\d{2}:\d{2}$/.test(t);

/** Screen 12 · Save event → (new walk-in client) + sp_create_booking, in one transaction. */
export async function createEvent(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireRole("Event Manager");
  const type = str(form, "event_type");
  const day = str(form, "day");
  const start = str(form, "start");
  const end = str(form, "end");
  if (!TYPES.includes(type) || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !okTime(start) || !okTime(end)) {
    return { error: "Please fill in the type, date and times." };
  }
  const menu = str(form, "menu") || "none";
  const catering = menu !== "none";
  const items = form.getAll("items").map(Number).filter(Number.isInteger);

  let eventId: number | null = null;
  const error = await attempt(() =>
    transaction(async (db) => {
      let clientId = type === "Public" ? null : num(form, "client_id");
      if (type !== "Public" && str(form, "new_client")) {
        const c = await db.query<{ client_id: number }>(
          `INSERT INTO client (full_name, phone, cnic, address) VALUES ($1, $2, $3, $4) RETURNING client_id`,
          [str(form, "nc_name"), str(form, "nc_phone"), str(form, "nc_cnic"), str(form, "nc_address")],
        );
        clientId = c.rows[0].client_id;
      }
      const r = await db.query<{ p_event_id: number }>(
        `CALL sp_create_booking(
           p_event_type => $1, p_event_name => $2, p_start_at => $3::timestamp, p_end_at => $4::timestamp,
           p_client_id => $5, p_venue_id => $6, p_service_address => $7, p_max_guests => $8,
           p_booking_fee => $9, p_ticket_price => $10, p_event_manager_id => $11,
           p_guest_count => $12, p_package_id => $13, p_item_ids => $14::int[])`,
        [
          type, str(form, "event_name"), `${day} ${start}`, endTimestamp(day, start, end),
          clientId,
          type === "Catering Only" ? null : num(form, "venue_id"),
          type === "Catering Only" ? str(form, "service_address") : null,
          type === "Catering Only" ? null : num(form, "max_guests"),
          type === "Public" ? null : num(form, "booking_fee"),
          type === "Public" ? num(form, "ticket_price") : null,
          s.id,
          catering ? num(form, "guest_count") : null,
          catering && /^\d+$/.test(menu) ? Number(menu) : null,
          catering ? items : [],
        ],
      );
      eventId = r.rows[0]?.p_event_id ?? null;
    }),
  );
  if (error || !eventId) return { error: error ?? "The event could not be saved." };
  return goWith(`/manager/events/${eventId}`, type === "Public" ? "Public event created and confirmed." : "Event saved. The 30% Advance has been requested from the client.");
}

/** Screen 12 · Edit event → UPDATE (triggers re-check venue, capacity and status rules), then refresh open payment requests. */
export async function updateEvent(_: FormState, form: FormData): Promise<FormState> {
  await requireRole("Event Manager");
  const id = num(form, "event_id");
  const day = str(form, "day");
  const start = str(form, "start");
  const end = str(form, "end");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !okTime(start) || !okTime(end)) return { error: "Please check the date and times." };
  const error = await attempt(() =>
    transaction(async (db) => {
      const r = await db.query(
        `UPDATE event SET
           event_name = $2, start_at = $3::timestamp, end_at = $4::timestamp,
           venue_id = CASE WHEN event_type = 'Catering Only' THEN NULL ELSE COALESCE($5::int, venue_id) END,
           service_address = CASE WHEN event_type = 'Catering Only' THEN $6 ELSE NULL END,
           max_guests = CASE WHEN event_type = 'Catering Only' THEN NULL ELSE $7::int END,
           booking_fee = CASE WHEN event_type = 'Public' THEN NULL ELSE $8::numeric END,
           ticket_price = CASE WHEN event_type = 'Public' THEN $9::numeric ELSE NULL END
         WHERE event_id = $1 AND status IN ('Requested', 'Confirmed')`,
        [id, str(form, "event_name"), `${day} ${start}`, endTimestamp(day, start, end), num(form, "venue_id"),
         str(form, "service_address") || null, num(form, "max_guests"), num(form, "booking_fee"), num(form, "ticket_price")],
      );
      if (r.rowCount === 0) throw Object.assign(new Error("This event can no longer be edited."), { code: "P0001" });
      await db.query(`CALL sp_refresh_requests($1)`, [id]);
    }),
  );
  if (error) return { error };
  return goWith(`/manager/events/${id}`, "Event updated.");
}

// ---------- Screen 13 · Event details ----------

function detail(form: FormData) {
  const id = num(form, "event_id");
  return { id, path: `/manager/events/${id}` };
}

export async function assignStaff(form: FormData) {
  await requireRole("Event Manager");
  const { id, path } = detail(form);
  const staff = num(form, "staff_id");
  const duty = str(form, "duty");
  if (!staff || !duty) return back(`${path}#staff`, "Choose a crew member and their duty.");
  const error = await attempt(() => query(`INSERT INTO event_staff (event_id, staff_id, duty) VALUES ($1, $2, $3)`, [id, staff, duty]));
  return back(`${path}#staff`, error, "Staff assigned.");
}

export async function removeStaff(form: FormData) {
  await requireRole("Event Manager");
  const { id, path } = detail(form);
  const error = await attempt(() => query(`DELETE FROM event_staff WHERE event_id = $1 AND staff_id = $2 AND rating IS NULL`, [id, num(form, "staff_id")]));
  return back(`${path}#staff`, error, "Staff removed.");
}

export async function rateStaff(form: FormData) {
  await requireRole("Event Manager");
  const { id, path } = detail(form);
  const error = await attempt(() =>
    query(
      `UPDATE event_staff es SET rating = $3 FROM event e
       WHERE es.event_id = e.event_id AND es.event_id = $1 AND es.staff_id = $2 AND e.end_at <= now()`,
      [id, num(form, "staff_id"), num(form, "rating")],
    ),
  );
  return back(`${path}#staff`, error, "Rating saved.");
}

export async function rateVendor(form: FormData) {
  await requireRole("Event Manager");
  const { id, path } = detail(form);
  const error = await attempt(() =>
    query(
      `UPDATE order_item oi SET vendor_rating = $3 FROM catering_order co JOIN event e USING (event_id)
       WHERE oi.order_id = co.order_id AND co.event_id = $1 AND oi.item_id = $2 AND oi.vendor_id IS NOT NULL AND e.end_at <= now()`,
      [id, num(form, "item_id"), num(form, "rating")],
    ),
  );
  return back(`${path}#vendors`, error, "Vendor rating saved.");
}

export async function addAttendee(form: FormData) {
  await requireRole("Event Manager");
  const { id, path } = detail(form);
  const name = str(form, "full_name");
  if (!name) return back(`${path}#guests`, "Enter the guest's name.");
  const error = await attempt(() =>
    query(
      `INSERT INTO attendee (event_id, full_name, phone, ticket_no, amount_paid)
       SELECT e.event_id, $2, NULLIF($3, ''),
              CASE WHEN e.event_type = 'Public' THEN 'T' || e.event_id || '-' || lpad((SELECT COUNT(*) + 1 FROM attendee WHERE event_id = e.event_id)::text, 4, '0') END,
              CASE WHEN e.event_type = 'Public' THEN COALESCE($4, e.ticket_price) END
       FROM event e WHERE e.event_id = $1`,
      [id, name, str(form, "phone"), num(form, "amount_paid")],
    ),
  );
  return back(`${path}#guests`, error, "Added to the list.");
}

export async function checkIn(form: FormData) {
  await requireRole("Event Manager");
  const { id, path } = detail(form);
  // Accepts the full QR token or the 8-character code printed on the pass.
  const code = str(form, "qr_code").replace(/^QR\s*·\s*/i, "").replace(/-/g, "").toLowerCase();
  const attendee = num(form, "attendee_id");
  let found = 0;
  const error = await attempt(async () => {
    const r = await query<{ attendee_id: number }>(
      `UPDATE attendee SET checked_in_at = now()
       WHERE event_id = $1 AND checked_in_at IS NULL AND (attendee_id = $2 OR (length($3) >= 8 AND qr_code LIKE $3 || '%'))
       RETURNING attendee_id`,
      [id, attendee, code],
    );
    found = r.length;
  });
  return back(`${path}#guests`, error ?? (found ? null : "No guest with that QR code is waiting to enter."), "Checked in.");
}

export async function completeEvent(form: FormData) {
  await requireRole("Event Manager");
  const { id, path } = detail(form);
  const error = await attempt(() => query(`UPDATE event SET status = 'Completed' WHERE event_id = $1`, [id]));
  return back(path, error, "Event marked as completed. The client can now rate it.");
}
