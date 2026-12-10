import { notFound } from "next/navigation";
import { ConfirmButton, SubmitButton } from "@/components/form-bits";
import { FilterForm } from "@/components/filter-form";
import { Enter } from "@/components/enter";
import { ButtonLink, Card, Chip, Field, Input, Note, PageHeading, RatingBoxes, Select, Sub, Table, Td } from "@/components/ui";
import { query, queryOne } from "@/lib/db";
import { bookingCode, date, longDate, money, time } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { addAttendee, assignStaff, checkIn, completeEvent, rateStaff, rateVendor, removeStaff } from "../actions";

type O = {
  event_id: number; event_name: string; event_type: string; status: string; start_at: string; end_at: string; location: string;
  client_name: string | null; client_phone: string | null; event_manager: string | null; event_manager_id: number | null; menu: string | null;
  guests: number | null; prep_status: string | null; catering_manager: string | null; total: string; balance: string;
  client_rating: number | null; client_feedback: string | null; max_guests: number | null; ticket_price: string | null; ended: boolean; email: string | null;
};

const shortQr = (q: string) => `${q.slice(0, 4)}-${q.slice(4, 8)}`.toUpperCase();

function RateForm({ action, fields, current }: { action: (f: FormData) => Promise<void>; fields: Record<string, string | number>; current: number | null }) {
  return (
    <form action={action} className="rate flex items-center gap-1">
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} name="rating" value={n} aria-label={`Rate ${n} of 5`}
          className={current && n <= current ? "h-[26px] w-[26px] rounded bg-primary text-xs font-semibold text-on-primary" : "h-[26px] w-[26px] rounded bg-[#f8f0e9] text-xs font-semibold text-muted"}>
          {n}
        </button>
      ))}
    </form>
  );
}

// Screen 13 · Event details — Event Manager
export const metadata = { title: "Event details" };

export default async function EventDetails({ params, searchParams }: PageProps<"/manager/events/[id]">) {
  await requireRole("Event Manager");
  const { id } = await params;
  const sp = await searchParams;
  const eventId = Number(id);
  if (!Number.isInteger(eventId)) notFound();
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const o = await queryOne<O>(
    `SELECT o.*, e.max_guests, e.ticket_price, (e.end_at <= now()) AS ended, c.email
     FROM v_event_overview o JOIN event e USING (event_id) LEFT JOIN client c ON c.client_id = o.client_id
     WHERE o.event_id = $1`,
    [eventId],
  );
  if (!o) notFound();

  const [staff, crew, vendors, attendees, counts] = await Promise.all([
    query<{ staff_id: number; full_name: string; role: string; duty: string; rating: number | null }>(
      `SELECT es.staff_id, s.full_name, s.role, es.duty, es.rating FROM event_staff es JOIN staff s USING (staff_id)
       WHERE es.event_id = $1 ORDER BY s.full_name`,
      [eventId],
    ),
    query<{ staff_id: number; label: string }>(
      `SELECT staff_id, full_name || ' · ' || role AS label FROM staff
       WHERE is_active AND staff_id NOT IN (SELECT staff_id FROM event_staff WHERE event_id = $1)
       ORDER BY (role = 'Operations') DESC, full_name`,
      [eventId],
    ),
    query<{ item_id: number; item_name: string; vendor_name: string; vendor_cost: string; vendor_rating: number | null }>(
      `SELECT oi.item_id, mi.item_name, v.vendor_name, oi.vendor_cost, oi.vendor_rating
       FROM order_item oi JOIN catering_order co USING (order_id) JOIN menu_item mi USING (item_id) JOIN vendor v USING (vendor_id)
       WHERE co.event_id = $1 ORDER BY mi.item_name`,
      [eventId],
    ),
    query<{ attendee_id: number; full_name: string; phone: string | null; qr_code: string; ticket_no: string | null; amount_paid: string | null; checked_in_at: string | null }>(
      `SELECT attendee_id, full_name, phone, qr_code, ticket_no, amount_paid, checked_in_at FROM attendee
       WHERE event_id = $1 AND ($2 = '' OR full_name ILIKE '%' || $2 || '%' OR phone ILIKE '%' || $2 || '%' OR ticket_no ILIKE '%' || $2 || '%')
       ORDER BY checked_in_at NULLS LAST, attendee_id LIMIT 200`,
      [eventId, q],
    ),
    queryOne<{ total: number; inside: number }>(
      `SELECT COUNT(*)::int AS total, COUNT(checked_in_at)::int AS inside FROM attendee WHERE event_id = $1`,
      [eventId],
    ),
  ]);

  const active = o.status === "Requested" || o.status === "Confirmed";
  const isPublic = o.event_type === "Public";
  const canComplete = o.status === "Confirmed" && o.ended;

  return (
    <>
      <PageHeading eyebrow="Event Manager" title="Event details" subtitle={`${o.event_name} • ${longDate(o.start_at)}`} />
      <Enter>
        <Card title={`Booking ${bookingCode(o.event_id)}`} right={<Chip>{o.status}</Chip>}>
          <p className="text-[15px]">
            {o.event_type} · {o.location} · {time(o.start_at)} – {time(o.end_at)} PKT · {o.guests ?? o.max_guests ?? 0} guests · {o.menu ?? "No catering"}
          </p>
          <div className="flex flex-col justify-between gap-x-6 gap-y-3 md:flex-row md:items-center">
            <div className="num text-[13px] leading-5 text-muted">
              {o.client_name ? <p>Client: {o.client_name} · {o.client_phone}{o.email ? ` · ${o.email}` : ""}</p> : <p>Takreebat public event · tickets at {money(o.ticket_price)}</p>}
              <p>
                Event manager: {o.event_manager ?? "not assigned"}
                {o.client_name && ` · Booking total ${money(o.total)} · Balance ${money(o.balance)}`}
                {o.prep_status && ` · Food: ${o.prep_status}${o.catering_manager ? ` (${o.catering_manager})` : ""}`}
              </p>
            </div>
            <div className="flex gap-2">
              {active && <ButtonLink href={`/manager/events/${o.event_id}/edit`} kind="secondary">Edit event</ButtonLink>}
              {canComplete && (
                <form action={completeEvent}>
                  <input type="hidden" name="event_id" value={o.event_id} />
                  <ConfirmButton title="Mark as completed?" message={`${o.client_name ? `${o.client_name} will be asked to rate the service. ` : ""}A completed event cannot be reopened.`} confirmLabel="Mark completed">Mark completed</ConfirmButton>
                </form>
              )}
            </div>
          </div>
          {o.status === "Requested" && !o.event_manager_id && <Note>This booking is waiting for review. Accept or decline it from the dashboard.</Note>}
          {canComplete && Number(o.balance) > 0 && <Note>The event has ended but {money(o.balance)} is still owed; it can be completed once Finance has approved the final payment.</Note>}
        </Card>

        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
          <Card id="staff" title="Staff on this event" right={<Chip kind="mulberry">{`${staff.length} assigned`}</Chip>}>
            <Table minWidth={460} head={["Staff", "Duty", "Rating", ""]} empty="No staff assigned yet.">
              {staff.map((m) => (
                <tr key={m.staff_id}>
                  <Td><span className="font-semibold">{m.full_name}</span><Sub>{m.role}</Sub></Td>
                  <Td>{m.duty}</Td>
                  <Td>{o.ended ? <RateForm action={rateStaff} fields={{ event_id: o.event_id, staff_id: m.staff_id }} current={m.rating} /> : <RatingBoxes value={m.rating} />}</Td>
                  <Td>
                    {!o.ended && m.rating === null && (
                      <form action={removeStaff}>
                        <input type="hidden" name="event_id" value={o.event_id} />
                        <input type="hidden" name="staff_id" value={m.staff_id} />
                        <SubmitButton kind="quiet" className="!text-danger" pendingText="Removing…">Remove</SubmitButton>
                      </form>
                    )}
                  </Td>
                </tr>
              ))}
            </Table>
            {active && (
              <form action={assignStaff} className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <input type="hidden" name="event_id" value={o.event_id} />
                <Field label="Add staff">
                  <Select name="staff_id" required defaultValue="">
                    <option value="" disabled>Select crew member</option>
                    {crew.map((c) => <option key={c.staff_id} value={c.staff_id}>{c.label}</option>)}
                  </Select>
                </Field>
                <Field label="Duty"><Input name="duty" required maxLength={50} placeholder="e.g. Waiter" /></Field>
                <SubmitButton>Assign</SubmitButton>
              </form>
            )}
            <Note>{o.ended ? "Click a number to rate each person." : "Ratings open after the event ends."} Inactive staff cannot be assigned.</Note>
          </Card>

          <Card id="vendors" title="Vendors & feedback" right={!o.ended ? <Chip kind="amber">After the event</Chip> : undefined}>
            {vendors.length === 0 && <p className="text-[13px] text-muted">No outside vendors on this event — everything is from the in-house kitchen.</p>}
            {vendors.map((v) => (
              <div key={v.item_id} className="flex flex-col gap-2 rounded-lg border border-line p-2.5">
                <p className="text-[13px] font-semibold">{v.item_name} · {v.vendor_name}</p>
                <p className="text-xs text-muted">Vendor cost {money(v.vendor_cost)}</p>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-muted">Your rating</span>
                  {o.ended ? <RateForm action={rateVendor} fields={{ event_id: o.event_id, item_id: v.item_id }} current={v.vendor_rating} /> : <RatingBoxes value={v.vendor_rating} />}
                </div>
              </div>
            ))}
            {o.client_name && (
              <div className="flex flex-col gap-1.5 rounded-lg bg-tint p-2.5">
                <p className="text-[13px] font-semibold">Client feedback</p>
                {o.client_rating ? (
                  <>
                    <RatingBoxes value={o.client_rating} />
                    {o.client_feedback && <p className="text-xs text-muted">“{o.client_feedback}”</p>}
                  </>
                ) : (
                  <p className="text-xs text-muted">The client is asked to rate the service once the event is completed. Their rating will appear here and in the reports.</p>
                )}
              </div>
            )}
          </Card>
        </div>

        {o.event_type !== "Catering Only" && (
          <Card
            id="guests"
            title={isPublic ? "Tickets & entry" : "Guest list & entry"}
            right={<Chip kind="mulberry">{`${counts?.total ?? 0} ${isPublic ? "tickets sold" : "on the guest list"} · ${counts?.inside ?? 0} checked in · limit ${o.max_guests}`}</Chip>}
          >
            <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
              <FilterForm action={`/manager/events/${o.event_id}`} label="Search" defaults={{ q: "" }} className="flex-1">
                <Field label="Search"><Input name="q" defaultValue={q} placeholder={isPublic ? "Search by name, phone or ticket number" : "Search by guest name or phone"} /></Field>
              </FilterForm>
              {active && (
                <form action={checkIn} className="flex items-end gap-3">
                  <input type="hidden" name="event_id" value={o.event_id} />
                  <Field label="Scan or type QR code"><Input name="qr_code" required placeholder="e.g. 8F3A-21C9" className="xl:w-44" /></Field>
                  <SubmitButton>Check in</SubmitButton>
                </form>
              )}
            </div>
            {active && (
              <form action={addAttendee} className="flex flex-col gap-3 rounded-lg border border-line p-2.5 md:flex-row md:items-end">
                <input type="hidden" name="event_id" value={o.event_id} />
                <Field label={isPublic ? "Ticket holder" : "Guest name"}><Input name="full_name" required /></Field>
                <Field label="Phone"><Input name="phone" /></Field>
                {isPublic && <Field label="Price paid"><Input type="number" name="amount_paid" min={0} defaultValue={Number(o.ticket_price ?? 0)} /></Field>}
                <SubmitButton kind="secondary">{isPublic ? "Sell ticket" : "Add guest"}</SubmitButton>
              </form>
            )}
            <Table head={[isPublic ? "Ticket holder" : "Guest", "Phone", isPublic ? "Ticket · price" : "QR code", "Entry"]} empty={q ? "Nobody matches this search." : "Nobody on the list yet."}>
              {attendees.map((a) => (
                <tr key={a.attendee_id}>
                  <Td className="font-semibold">{a.full_name}</Td>
                  <Td>{a.phone ?? "—"}</Td>
                  <Td>{a.ticket_no ? <>{a.ticket_no} · {money(a.amount_paid)}<Sub>QR · {shortQr(a.qr_code)}</Sub></> : `QR · ${shortQr(a.qr_code)}`}</Td>
                  <Td>
                    {a.checked_in_at ? (
                      <Chip kind="green">{`Checked in · ${time(a.checked_in_at)}`}</Chip>
                    ) : active ? (
                      <form action={checkIn} className="flex items-center gap-2">
                        <input type="hidden" name="event_id" value={o.event_id} />
                        <input type="hidden" name="attendee_id" value={a.attendee_id} />
                        <Chip>Not arrived</Chip>
                        <SubmitButton kind="quiet" pendingText="Checking in…">Check in</SubmitButton>
                      </form>
                    ) : (
                      <Chip>{`Did not attend · ${date(o.start_at)}`}</Chip>
                    )}
                  </Td>
                </tr>
              ))}
            </Table>
            <Note>
              {isPublic ? "Public events sell numbered tickets with the price actually paid." : "Private events use a guest list."} Each guest gets a QR code that is scanned at the gate; the list can never exceed the event limit.
            </Note>
          </Card>
        )}
      </Enter>
    </>
  );
}
