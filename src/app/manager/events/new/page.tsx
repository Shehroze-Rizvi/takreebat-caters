import { Flash, PageHeading } from "@/components/ui";
import { STANDALONE_SERVICE_CHARGE } from "@/lib/config";
import { todayPk } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { createEvent } from "../actions";
import { formOptions } from "../data";
import { EventForm } from "../event-form";

// Screen 12 · Create event
export default async function NewEventPage({ searchParams }: PageProps<"/manager/events/new">) {
  await requireRole("Event Manager");
  const sp = await searchParams;
  const opts = await formOptions();
  return (
    <>
      <PageHeading eyebrow="Event Manager" title="Create / edit event" subtitle="Set the event type, schedule and pricing." />
      <Flash error={sp.error} />
      <EventForm
        action={createEvent}
        editing={false}
        standaloneCharge={STANDALONE_SERVICE_CHARGE}
        today={todayPk()}
        initial={{ event_type: "Private", event_name: "", client_id: opts.clients[0]?.id ?? null, venue_id: null, service_address: "", day: "", start: "18:00", end: "22:00", max_guests: null, booking_fee: null, ticket_price: null }}
        {...opts}
      />
    </>
  );
}
