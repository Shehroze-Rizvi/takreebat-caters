"use server";

import { query, queryOne } from "@/lib/db";
import { attempt } from "@/lib/errors";
import { back, go, num, str } from "@/lib/flash";
import { requireRole } from "@/lib/session";

/** The client's own catering order for an event, or a redirect with an error. */
async function ownOrder(form: FormData) {
  const s = await requireRole("Client");
  const eventId = num(form, "event_id");
  const row = await queryOne<{ event_id: number; order_id: number | null; guest_count: number | null }>(
    `SELECT e.event_id, co.order_id, co.guest_count FROM event e LEFT JOIN catering_order co USING (event_id)
     WHERE e.event_id = $1 AND e.client_id = $2`,
    [eventId, s.id],
  );
  if (!row) return go("/client");
  return { path: `/client/bookings/${row.event_id}`, eventId: row.event_id, orderId: row.order_id, guestCount: row.guest_count };
}

export async function confirmGuests(form: FormData) {
  const { path, eventId, orderId } = await ownOrder(form);
  const error = await attempt(() => query(`CALL sp_confirm_guests($1)`, [orderId]));
  // The payment follows only once the Advance has been requested.
  const due = await queryOne(`SELECT 1 FROM payment WHERE event_id = $1 AND stage = 'Guest Confirmation' AND status = 'Sent'`, [eventId]);
  return back(path, error, due ? "Guest count confirmed. The Guest Confirmation payment is now under My payments." : "Guest count confirmed.");
}

export async function changeGuests(form: FormData) {
  const { path, orderId, guestCount } = await ownOrder(form);
  const guests = num(form, "guests");
  if (!guests || guests < 1) return back(path, "Enter a guest count above zero.");
  if (guests === guestCount) return back(path, `The guest count is already ${guests}.`);
  const error = await attempt(() => query(`CALL sp_change_guest_count($1, $2)`, [orderId, guests]));
  return back(path, error, "Guest count updated. Your bill and payments have been recalculated.");
}

export async function confirmMenu(form: FormData) {
  const { path, orderId } = await ownOrder(form);
  const error = await attempt(() => query(`CALL sp_confirm_menu($1)`, [orderId]));
  return back(path, error, "Menu confirmed.");
}

export async function swapDish(form: FormData) {
  const { path, orderId } = await ownOrder(form);
  const remove = num(form, "remove");
  const add = num(form, "add");
  if (!remove && !add) return back(path, "Choose a dish to remove or add.");
  const error = await attempt(() =>
    query(`CALL sp_change_menu($1, $2::int[], $3::int[])`, [orderId, remove ? [remove] : [], add ? [add] : []]),
  );
  return back(path, error, "Menu updated.");
}

export async function rateEvent(form: FormData) {
  const { path, eventId } = await ownOrder(form);
  const rating = num(form, "rating");
  if (!rating || rating < 1 || rating > 5) return back(path, "Choose a rating from 1 to 5.");
  const error = await attempt(() =>
    query(`UPDATE event SET client_rating = $2, client_feedback = NULLIF($3, '') WHERE event_id = $1`, [eventId, rating, str(form, "feedback")]),
  );
  return back(path, error, "Thank you for your feedback!");
}
