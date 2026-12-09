import { SubmitButton } from "@/components/form-bits";
import { ButtonLink, Card, Chip, Field, Flash, Input, Note, PageHeading, Select, Table, Td } from "@/components/ui";
import { query, queryOne } from "@/lib/db";
import { bookingCode, date, money } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { submitPayment } from "./actions";

const STAGE_LABEL: Record<string, string> = {
  Advance: "Advance (30%)",
  "Guest Confirmation": "Guest Confirmation (to 80%)",
  Final: "Final (remainder)",
  "Change Advance": "Change Advance (30% of a late change)",
  Refund: "Refund to you",
};

// Screen 09 · My payments
export default async function MyPayments({ searchParams }: PageProps<"/client/payments">) {
  const s = await requireRole("Client");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const status = typeof sp.status === "string" ? sp.status : "";

  const bookings = await query<{ event_id: number; event_name: string; status: string }>(
    `SELECT event_id, event_name, status FROM event WHERE client_id = $1
     ORDER BY (status IN ('Requested','Confirmed')) DESC, start_at DESC`,
    [s.id],
  );
  if (bookings.length === 0) {
    return (
      <>
        <PageHeading eyebrow="Client" title="My payments" subtitle="Track instalments and submit payment references." />
        <Card><p className="text-[15px] text-muted">No bookings yet, so nothing to pay.</p></Card>
      </>
    );
  }
  const selected = bookings.find((b) => String(b.event_id) === sp.booking) ?? bookings[0];

  const [bal, rows] = await Promise.all([
    queryOne<{ total: string; paid: string; refunded: string; balance: string }>(
      `SELECT total, paid, refunded, balance FROM v_event_balance WHERE event_id = $1`,
      [selected.event_id],
    ),
    query<{ payment_id: number; stage: string; amount: string; due_date: string; status: string; method: string | null; reference_no: string | null }>(
      `SELECT payment_id, stage, amount, due_date, status, method, reference_no FROM payment
       WHERE event_id = $1 AND ($2 = '' OR stage ILIKE '%' || $2 || '%' OR reference_no ILIKE '%' || $2 || '%')
         AND ($3 = '' OR status = $3)
       ORDER BY created_at, payment_id`,
      [selected.event_id, q, status],
    ),
  ]);
  const payable = rows.filter((r) => r.status === "Sent" && r.stage !== "Refund");

  return (
    <>
      <PageHeading eyebrow="Client" title="My payments" subtitle="Track instalments and submit payment references." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="flex flex-col gap-4">
        <Card
          title={`${bookingCode(selected.event_id)} · ${selected.event_name}`}
          right={<ButtonLink href={`/client/bookings/${selected.event_id}`} kind="secondary">Booking details</ButtonLink>}
        >
          <p className="text-[15px] font-semibold">
            Booking total {money(bal?.total)} · Approved {money(bal?.paid)}
            {Number(bal?.refunded) > 0 && ` · Refunded ${money(bal?.refunded)}`} · Balance due {money(bal?.balance)}
          </p>
          {bookings.length > 1 && (
            <form action="/client/payments" className="flex items-end gap-3">
              <Field label="Booking" className="max-w-md">
                <Select name="booking" defaultValue={selected.event_id}>
                  {bookings.map((b) => <option key={b.event_id} value={b.event_id}>{bookingCode(b.event_id)} · {b.event_name} ({b.status})</option>)}
                </Select>
              </Field>
              <button className="rounded-md bg-soft px-3 py-2 text-[13px] font-semibold">Show</button>
            </form>
          )}
        </Card>

        <Card title="Payment schedule">
          <form action="/client/payments" className="flex items-end gap-3">
            <input type="hidden" name="booking" value={selected.event_id} />
            <Field label="Search"><Input name="q" defaultValue={q} placeholder="Search by instalment or reference" /></Field>
            <Field label="Status">
              <Select name="status" defaultValue={status}>
                <option value="">All statuses</option>
                {["Sent", "Submitted", "Approved", "Discarded"].map((x) => <option key={x}>{x}</option>)}
              </Select>
            </Field>
            <button className="rounded-md bg-soft px-3 py-2 text-[13px] font-semibold">Filter</button>
          </form>
          <Table head={["Instalment", "Amount", "Due date", "Reference", "Status"]} empty="No payments have been requested yet. The 30% advance is requested once an event manager accepts your booking.">
            {rows.map((r) => (
              <tr key={r.payment_id}>
                <Td>{STAGE_LABEL[r.stage] ?? r.stage}</Td>
                <Td>{money(r.amount)}</Td>
                <Td>{date(r.due_date)}</Td>
                <Td>{r.reference_no ? `${r.method} · ${r.reference_no}` : r.method ?? "—"}</Td>
                <Td><Chip>{r.status}</Chip></Td>
              </tr>
            ))}
          </Table>
          <Note>Discarded payments do not count toward the total paid. A discarded payment is requested again automatically.</Note>
        </Card>

        <Card title="Submit Payment">
          {payable.length === 0 ? (
            <p className="text-[15px] text-muted">There is nothing waiting for payment on this booking.</p>
          ) : (
            <form action={submitPayment} className="flex flex-col gap-3">
              <input type="hidden" name="booking" value={selected.event_id} />
              <div className="flex gap-3">
                <Field label="Instalment">
                  <Select name="payment_id" required>
                    {payable.map((p) => <option key={p.payment_id} value={p.payment_id}>{p.stage} · {money(p.amount)}</option>)}
                  </Select>
                </Field>
                <Field label="Method">
                  <Select name="method" required defaultValue="Bank Transfer">
                    {["Bank Transfer", "Cash", "Card", "Mobile Wallet"].map((m) => <option key={m}>{m}</option>)}
                  </Select>
                </Field>
                <Field label="Reference number"><Input name="reference_no" maxLength={50} placeholder="e.g. TRX-204819" /></Field>
              </div>
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted">Finance reviews references before marking payments Approved.</p>
                <SubmitButton>Submit Payment</SubmitButton>
              </div>
            </form>
          )}
        </Card>
      </div>
    </>
  );
}
