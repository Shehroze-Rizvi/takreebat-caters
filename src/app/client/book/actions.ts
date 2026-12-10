"use server";

import { STANDALONE_SERVICE_CHARGE } from "@/lib/config";
import { queryOne } from "@/lib/db";
import { attempt } from "@/lib/errors";
import { go, num, str } from "@/lib/flash";
import type { FormState } from "@/lib/form-state";
import { requireRole } from "@/lib/session";

/** "2026-12-19" + "23:00" → "2026-12-20 01:00" when the end time is past midnight. */
function endTimestamp(day: string, start: string, end: string): string {
  if (end > start) return `${day} ${end}`;
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return `${d.toISOString().slice(0, 10)} ${end}`;
}

/** Screen 07 · Submit booking request → sp_create_booking (status Requested). */
export async function createBooking(_: FormState, form: FormData): Promise<FormState> {
  const s = await requireRole("Client");
  const type = str(form, "event_type");
  const day = str(form, "day");
  const start = str(form, "start");
  const end = str(form, "end");
  const guests = num(form, "guests");
  const menu = str(form, "menu");
  const items = str(form, "items").split(",").filter(Boolean).map(Number);

  if (!["Private", "Catering Only"].includes(type) || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end) || !guests) {
    return { error: "Some booking details are missing. Go back to event details and check the date, times and guest count." };
  }
  const catering = menu !== "none";
  if (type === "Catering Only" && !catering) return { error: "Catering Only needs a menu." };

  let eventId: number | null = null;
  const error = await attempt(async () => {
    const row = await queryOne<{ p_event_id: number }>(
      `CALL sp_create_booking(
         p_event_type => $1, p_event_name => $2, p_start_at => $3::timestamp, p_end_at => $4::timestamp,
         p_client_id => $5, p_venue_id => $6, p_service_address => $7, p_max_guests => $8,
         p_booking_fee => $9, p_guest_count => $10, p_package_id => $11, p_item_ids => $12::int[])`,
      [
        type,
        str(form, "event_name") || "My event",
        `${day} ${start}`,
        endTimestamp(day, start, end),
        s.id,
        type === "Private" ? num(form, "venue_id") : null,
        type === "Catering Only" ? str(form, "address") : null,
        type === "Private" ? guests : null,
        type === "Catering Only" ? STANDALONE_SERVICE_CHARGE : null,
        catering ? guests : null,
        catering && /^\d+$/.test(menu) ? Number(menu) : null,
        catering ? items : [],
      ],
    );
    eventId = row?.p_event_id ?? null;
  });
  if (error || !eventId) return { error: error ?? "The booking could not be created." };
  go(`/client/bookings/${eventId}?submitted=1`);
}
