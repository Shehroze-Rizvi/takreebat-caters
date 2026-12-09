import { redirect } from "next/navigation";
import { queryOne } from "@/lib/db";
import { requireRole } from "@/lib/session";

// "Booking details" in the sidebar opens the client's next active booking
// (or the most recent one); the dashboard lists all of them.
export default async function BookingsIndex() {
  const s = await requireRole("Client");
  const b = await queryOne<{ event_id: number }>(
    `SELECT event_id FROM event WHERE client_id = $1
     ORDER BY (status IN ('Requested','Confirmed') AND start_at >= now()) DESC,
              CASE WHEN start_at >= now() THEN start_at END ASC, start_at DESC
     LIMIT 1`,
    [s.id],
  );
  redirect(b ? `/client/bookings/${b.event_id}` : "/client?ok=" + encodeURIComponent("You have no bookings yet."));
}
