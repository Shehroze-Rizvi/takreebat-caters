import Link from "next/link";
import { Card, Chip, Field, Flash, Input, Note, PageHeading, Select, Sub, Table, Td } from "@/components/ui";
import { query } from "@/lib/db";
import { bookingCode, date } from "@/lib/format";
import { requireRole } from "@/lib/session";

// Screen 16 · Catering orders list
export default async function CateringOrders({ searchParams }: PageProps<"/catering">) {
  const s = await requireRole("Catering Manager");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const prep = typeof sp.prep === "string" ? sp.prep : "";
  const scope = sp.scope === "all" ? "all" : "upcoming";

  const orders = await query<{
    order_id: number; event_id: number; event_name: string; start_at: string; guests: number; billed_guests: number;
    prep_status: string; status: string; catering_manager: string | null; mine: boolean; ready: boolean;
  }>(
    `SELECT o.order_id, o.event_id, o.event_name, o.start_at, o.guests, b.billed_guests, o.prep_status, o.status,
            o.catering_manager, (co.catering_manager_id = $4) AS mine,
            (o.status = 'Confirmed' AND o.menu_confirmed AND o.guests_confirmed AND NOT EXISTS (
               SELECT 1 FROM payment p WHERE p.event_id = o.event_id AND p.stage IN ('Advance','Guest Confirmation','Change Advance')
               AND p.status IN ('Sent','Submitted'))) AS ready
     FROM v_event_overview o JOIN v_event_bill b USING (event_id) JOIN catering_order co ON co.order_id = o.order_id
     WHERE o.order_id IS NOT NULL AND o.status <> 'Cancelled'
       AND ($1 = '' OR o.event_name ILIKE '%' || $1 || '%' OR 'TK-' || lpad(o.event_id::text, 3, '0') ILIKE '%' || $1 || '%')
       AND ($2 = '' OR o.prep_status = $2)
       AND ($3 = 'all' OR o.end_at >= now() - INTERVAL '1 day' OR o.prep_status <> 'Served')
     ORDER BY (o.start_at >= now() - INTERVAL '1 day') DESC, CASE WHEN o.start_at >= now() - INTERVAL '1 day' THEN o.start_at END, o.start_at DESC`,
    [q, prep, scope, s.id],
  );

  return (
    <>
      <PageHeading eyebrow="Catering Manager" title="Catering orders list" subtitle="Review guest counts and preparation status by event." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="flex flex-col gap-4">
        <Card title="Catering orders" right={<Chip kind="mulberry">{`${orders.length} orders`}</Chip>}>
          <form action="/catering" className="flex items-end gap-3">
            <Field label="Search"><Input name="q" defaultValue={q} placeholder="Search by event or booking ID" /></Field>
            <Field label="Preparation status">
              <Select name="prep" defaultValue={prep}>
                <option value="">All statuses</option>
                {["Not Started", "In Preparation", "Served"].map((x) => <option key={x}>{x}</option>)}
              </Select>
            </Field>
            <Field label="Show">
              <Select name="scope" defaultValue={scope}>
                <option value="upcoming">Upcoming and open</option>
                <option value="all">All orders</option>
              </Select>
            </Field>
            <button className="rounded-md bg-soft px-3 py-2 text-[13px] font-semibold">Filter</button>
          </form>
          <Table head={["Event", "Event date", "Guest count", "Portions to cook", "Preparation"]} empty="No catering orders match.">
            {orders.map((o) => (
              <tr key={o.order_id}>
                <Td>
                  <Link href={`/catering/orders/${o.order_id}`} className="font-semibold hover:underline">{o.event_name} · {bookingCode(o.event_id)}</Link>
                  <Sub>{o.catering_manager ? (o.mine ? "Assigned to you" : `Catering manager: ${o.catering_manager}`) : "No catering manager yet"}</Sub>
                </Td>
                <Td>{date(o.start_at)}</Td>
                <Td>{o.guests}</Td>
                <Td>{o.billed_guests}</Td>
                <Td>
                  <span className="flex items-center gap-2">
                    <Chip>{o.prep_status}</Chip>
                    {o.prep_status === "Not Started" && o.status === "Requested" && <Chip kind="amber">Booking not confirmed</Chip>}
                    {o.prep_status === "Not Started" && o.ready && <Chip kind="green">Ready to cook</Chip>}
                  </span>
                </Td>
              </tr>
            ))}
          </Table>
        </Card>
        <Note>Only events with catering appear here. Guest count excludes the food buffer; portions to cook include it (10% for 100 guests or more, 5% below).</Note>
      </div>
    </>
  );
}
