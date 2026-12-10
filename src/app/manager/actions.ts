"use server";

import { query } from "@/lib/db";
import { attempt } from "@/lib/errors";
import { back, num } from "@/lib/flash";
import { requireRole } from "@/lib/session";

/** Screen 13B · Accept → sp_accept_request (manager assigned, Advance requested). */
export async function acceptRequest(form: FormData) {
  const s = await requireRole("Event Manager");
  const eventId = num(form, "event_id");
  const fee = num(form, "booking_fee");
  const error = await attempt(() => query(`CALL sp_accept_request($1, $2, $3)`, [eventId, s.id, fee]));
  return back(error ? `/manager?review=${eventId}` : `/manager/events/${eventId}`, error, "Request accepted. The 30% Advance has been sent to the client.");
}

/** Screen 13B · Decline → sp_decline_request (only before any payment is requested). */
export async function declineRequest(form: FormData) {
  const s = await requireRole("Event Manager");
  const eventId = num(form, "event_id");
  const error = await attempt(() => query(`CALL sp_decline_request($1, $2)`, [eventId, s.id]));
  return back(error ? `/manager?review=${eventId}` : "/manager", error, "Request declined and the date released.");
}
