import Link from "next/link";
import { FilterForm } from "@/components/filter-form";
import { Enter } from "@/components/enter";
import { ButtonLink, Card, Chip, Field, Input, Kpi, Note, PageHeading, Select, Table, Td } from "@/components/ui";
import { query, queryOne } from "@/lib/db";
import { bookingCode, countdown, date, dateTime, money, shortDate } from "@/lib/format";
import { requireRole } from "@/lib/session";

// Screen 04 · Client dashboard
export const metadata = { title: "Dashboard" };

export default async function ClientDashboard({ searchParams }: PageProps<"/client">) {
  const s = await requireRole("Client");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const status = typeof sp.status === "string" ? sp.status : "";

  const [upcoming, due, deadline, bookings, reminders] = await Promise.all([
    queryOne<{ n: number; next: string | null }>(
      `SELECT COUNT(*)::int AS n, MIN(start_at) AS next FROM event
       WHERE client_id = $1 AND status IN ('Requested', 'Confirmed') AND start_at >= now()`,
      [s.id],
    ),
    queryOne<{ amount: string; stage: string; due_date: string }>(
      `SELECT p.amount, p.stage, p.due_date FROM payment p JOIN event e USING (event_id)
       WHERE e.client_id = $1 AND p.status = 'Sent' AND p.stage <> 'Refund' AND e.status IN ('Requested', 'Confirmed')
       ORDER BY p.due_date, p.payment_id LIMIT 1`,
      [s.id],
    ),
    queryOne<{ due_at: string; what: string }>(
      `SELECT due_at, what FROM (
         SELECT menu_deadline AS due_at, 'Menu' AS what FROM v_event_overview
          WHERE client_id = $1 AND status IN ('Requested','Confirmed') AND menu_confirmed = FALSE
         UNION ALL
         SELECT guest_deadline, 'Guest count' FROM v_event_overview
          WHERE client_id = $1 AND status IN ('Requested','Confirmed') AND guests_confirmed = FALSE
       ) d WHERE due_at > now() ORDER BY due_at LIMIT 1`,
      [s.id],
    ),
    query<{ event_id: number; event_name: string; event_type: string; status: string; start_at: string; location: string; client_rating: number | null }>(
      `SELECT event_id, event_name, event_type, status, start_at, location, client_rating FROM v_event_overview
       WHERE client_id = $1
         AND ($2 = '' OR event_name ILIKE '%' || $2 || '%' OR 'TK-' || lpad(event_id::text, 3, '0') ILIKE '%' || $2 || '%')
         AND ($3 = '' OR status = $3)
       ORDER BY (status IN ('Requested','Confirmed')) DESC, start_at DESC`,
      [s.id, q, status],
    ),
    query<{ reminder_type: string; event_id: number; message: string }>(
      `SELECT reminder_type, event_id, message FROM v_due_reminders WHERE client_id = $1 ORDER BY due_at`,
      [s.id],
    ),
  ]);

  return (
    <>
      <PageHeading eyebrow="Client" title="Dashboard" subtitle="Track bookings, deadlines and payments in one place." />
      <Enter>
        <div className="grid gap-3 md:grid-cols-3">
          <Kpi label="Upcoming bookings" value={upcoming?.n ?? 0} sub={upcoming?.next ? `Next event: ${shortDate(upcoming.next)}` : "No upcoming events"} />
          <Kpi label="Payment due" value={due ? money(due.amount) : "Nothing due"} sub={due ? `${due.stage} · ${shortDate(due.due_date)}` : "All requested payments are made"} />
          <Kpi
            label="Next deadline"
            value={deadline ? countdown(deadline.due_at).label.replace(" left", "") : "None"}
            sub={deadline ? `${deadline.what} · ${dateTime(deadline.due_at)}` : "No menu or guest deadlines pending"}
          />
        </div>

        <Card title="My bookings" right={<ButtonLink href="/client/book">New Booking</ButtonLink>}>
          <FilterForm action="/client" defaults={{ q: "", status: "" }}>
            <Field label="Search"><Input name="q" defaultValue={q} placeholder="Search by event name or booking ID" /></Field>
            <Field label="Status">
              <Select name="status" defaultValue={status}>
                <option value="">All statuses</option>
                {["Requested", "Confirmed", "Completed", "Cancelled"].map((x) => <option key={x}>{x}</option>)}
              </Select>
            </Field>
          </FilterForm>
          <Table head={["Event / booking ID", "Type", "Date", "Status", "Action"]} empty={q || status ? "No bookings match this search." : "No bookings yet. Start with New Booking."}>
            {bookings.map((b) => (
              <tr key={b.event_id}>
                <Td>{b.event_name} · {bookingCode(b.event_id)}</Td>
                <Td>{b.event_type}</Td>
                <Td>{date(b.start_at)}</Td>
                <Td><Chip>{b.status}</Chip></Td>
                <Td>
                  <ButtonLink href={`/client/bookings/${b.event_id}`} kind="secondary">
                    {b.status === "Completed" && !b.client_rating ? "View & rate" : "View booking"}
                  </ButtonLink>
                </Td>
              </tr>
            ))}
          </Table>
        </Card>

        <Card title="Action needed" right={<ButtonLink href="/client/payments" kind="secondary">My payments</ButtonLink>}>
          {reminders.length === 0 ? (
            <p className="text-[15px] text-muted">You are all caught up.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {reminders.map((r, i) => (
                <li key={i} className="flex flex-col gap-1.5 text-[15px] sm:flex-row sm:items-center sm:gap-3">
                  <Chip kind={r.reminder_type === "Payment due" ? "amber" : r.reminder_type === "Feedback request" ? "green" : "mulberry"}>{r.reminder_type}</Chip>
                  <Link href={r.reminder_type === "Payment due" ? `/client/payments?booking=${r.event_id}` : `/client/bookings/${r.event_id}`} className="hover:underline">
                    {r.message}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Note>Menus must be confirmed 72 hours before the event and the guest count 5 days before. Times are Pakistan time (PKT).</Note>
        </Card>
      </Enter>
    </>
  );
}
