import { notFound } from "next/navigation";
import { PageHeading } from "@/components/ui";
import { STANDALONE_SERVICE_CHARGE } from "@/lib/config";
import { queryOne } from "@/lib/db";
import { todayPk } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { updateEvent } from "../../actions";
import { formOptions } from "../../data";
import { EventForm, type EventValues } from "../../event-form";

// Screen 12 · Edit event
export const metadata = { title: "Edit event" };

export default async function EditEventPage({ params }: PageProps<"/manager/events/[id]/edit">) {
  await requireRole("Event Manager");
  const { id } = await params;
  const eventId = Number(id);
  if (!Number.isInteger(eventId)) notFound();
  const e = await queryOne<EventValues & { status: string }>(
    `SELECT event_id, event_type, event_name, client_id, venue_id, COALESCE(service_address, '') AS service_address,
            to_char(start_at, 'YYYY-MM-DD') AS day, to_char(start_at, 'HH24:MI') AS start, to_char(end_at, 'HH24:MI') AS "end",
            max_guests, booking_fee::float8 AS booking_fee, ticket_price::float8 AS ticket_price, status
     FROM event WHERE event_id = $1`,
    [eventId],
  );
  if (!e) notFound();
  const opts = await formOptions();
  return (
    <>
      <PageHeading eyebrow="Event Manager" title="Create / edit event" subtitle={`Editing ${e.event_name}`} />
      {e.status === "Requested" || e.status === "Confirmed" ? (
        <EventForm action={updateEvent} editing standaloneCharge={STANDALONE_SERVICE_CHARGE} today={todayPk()} initial={e} {...opts} />
      ) : (
        <p className="text-[15px] text-muted">This event is {e.status} and can no longer be edited.</p>
      )}
    </>
  );
}
