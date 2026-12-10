import { ConfirmButton, SubmitButton } from "@/components/form-bits";
import { FilterForm } from "@/components/filter-form";
import { Modal, ModalClose } from "@/components/modal";
import { Enter } from "@/components/enter";
import { ButtonLink, Card, Chip, Field, Input, Kpi, Note, PageHeading, Select, Sub, Table, Td } from "@/components/ui";
import { query, queryOne } from "@/lib/db";
import { bookingCode, date, monthLabel, money, plural, todayPk } from "@/lib/format";
import { readFlash } from "@/lib/flash";
import { requireRole } from "@/lib/session";
import { cancelBooking, reviewPayment, runDailyJob, sendRefund } from "./actions";

const STAGE: Record<string, string> = { Advance: "Advance (30%)", "Guest Confirmation": "Guest Confirmation (to 80%)", Final: "Final (remainder)", "Change Advance": "Change Advance" };

// Screen 20 · Payments review — Finance
export const metadata = { title: "Payments review" };

export default async function PaymentsReview({ searchParams }: PageProps<"/finance">) {
  await requireRole("Finance");
  const sp = await searchParams;
  const flash = await readFlash();
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const show = sp.show === "all" ? "all" : "outstanding";
  const cancelId = typeof sp.cancel === "string" ? Number(sp.cancel) : null;

  const [kpi, submitted, balances, refunds] = await Promise.all([
    queryOne<{ n_sub: number; sum_sub: string; n_due: number; sum_due: string; received: string }>(
      `SELECT
         (SELECT COUNT(*) FROM payment WHERE status = 'Submitted' AND stage <> 'Refund')::int AS n_sub,
         (SELECT COALESCE(SUM(amount), 0) FROM payment WHERE status = 'Submitted' AND stage <> 'Refund') AS sum_sub,
         (SELECT COUNT(*) FROM payment p JOIN event e USING (event_id) WHERE p.status = 'Sent' AND p.stage <> 'Refund'
            AND e.status IN ('Requested','Confirmed') AND p.due_date <= CURRENT_DATE + 7)::int AS n_due,
         (SELECT COALESCE(SUM(p.amount), 0) FROM payment p JOIN event e USING (event_id) WHERE p.status = 'Sent' AND p.stage <> 'Refund'
            AND e.status IN ('Requested','Confirmed') AND p.due_date <= CURRENT_DATE + 7) AS sum_due,
         (SELECT COALESCE(SUM(net_revenue), 0) FROM v_monthly_revenue WHERE month = date_trunc('month', CURRENT_DATE)::date) AS received`,
    ),
    query<{ payment_id: number; event_id: number; event_name: string; client_name: string; stage: string; amount: string; method: string; reference_no: string | null; paid_at: string }>(
      `SELECT p.payment_id, e.event_id, e.event_name, c.full_name AS client_name, p.stage, p.amount, p.method, p.reference_no, p.paid_at
       FROM payment p JOIN event e USING (event_id) JOIN client c USING (client_id)
       WHERE p.status = 'Submitted' AND p.stage <> 'Refund' ORDER BY p.paid_at, p.payment_id`,
    ),
    query<{ event_id: number; event_name: string; client_name: string; start_at: string; status: string; total: string; paid: string; balance: string; next_stage: string | null; next_due: string | null; next_status: string | null; overdue: boolean }>(
      `SELECT o.event_id, o.event_name, o.client_name, o.start_at, o.status, o.total, o.paid, o.balance,
              n.stage AS next_stage, n.due_date AS next_due, n.status AS next_status, (n.due_date < CURRENT_DATE AND n.status = 'Sent') AS overdue
       FROM v_event_overview o
       LEFT JOIN LATERAL (SELECT stage, due_date, status FROM payment p WHERE p.event_id = o.event_id AND p.status IN ('Sent','Submitted') AND p.stage <> 'Refund'
                          ORDER BY due_date, payment_id LIMIT 1) n ON TRUE
       WHERE o.client_id IS NOT NULL AND o.status IN ('Requested','Confirmed','Completed')
         AND ($1 = 'all' OR o.balance > 0) AND ($1 = 'all' OR o.status <> 'Completed')
         AND ($2 = '' OR o.event_name ILIKE '%' || $2 || '%' OR o.client_name ILIKE '%' || $2 || '%' OR 'TK-' || lpad(o.event_id::text, 3, '0') ILIKE '%' || $2 || '%')
       ORDER BY overdue DESC NULLS LAST, o.start_at`,
      [show, q],
    ),
    query<{ payment_id: number; event_id: number; event_name: string; client_name: string; event_status: string; amount: string; status: string }>(
      `SELECT p.payment_id, e.event_id, e.event_name, c.full_name AS client_name, e.status AS event_status, p.amount, p.status
       FROM payment p JOIN event e USING (event_id) JOIN client c USING (client_id)
       WHERE p.stage = 'Refund' AND p.status IN ('Sent','Submitted') ORDER BY p.created_at`,
    ),
  ]);
  // The list as it is filtered now, so opening and closing a dialog keeps the filter.
  const filter = new URLSearchParams({ ...(q && { q }), ...(show === "all" && { show }) }).toString();
  const listHref = filter ? `/finance?${filter}` : "/finance";
  const cancelling = cancelId ? balances.find((b) => b.event_id === cancelId) ?? null : null;

  return (
    <>
      <PageHeading eyebrow="Finance" title="Payments review" subtitle="Approve client payments, track balances and send refunds." />
      <Enter>
        <div className="grid gap-3 md:grid-cols-3">
          <Kpi label="Awaiting review" value={plural(kpi?.n_sub ?? 0, "payment")} sub={`${money(kpi?.sum_sub)} reported by clients`} />
          <Kpi label="Due in the next 7 days" value={money(kpi?.sum_due)} sub={`${plural(kpi?.n_due ?? 0, "request")} sent to clients`} />
          <Kpi label="Received this month" value={money(kpi?.received)} sub={`${monthLabel(todayPk())} · net of refunds`} />
        </div>

        <Card title="Awaiting review" right={<Chip kind="amber">{`${submitted.length} submitted`}</Chip>}>
          <Table head={["Booking", "Instalment", "Amount", "Method · reference", "Paid on", "Action"]} empty="Nothing to review. Submitted payments appear here.">
            {submitted.map((p) => (
              <tr key={p.payment_id}>
                <Td><span className="font-semibold">{bookingCode(p.event_id)} · {p.event_name}</span><Sub>{p.client_name}</Sub></Td>
                <Td>{STAGE[p.stage] ?? p.stage}</Td>
                <Td>{money(p.amount)}</Td>
                <Td>{p.method}<Sub>{p.reference_no ?? "No reference"}</Sub></Td>
                <Td>{date(p.paid_at)}</Td>
                <Td>
                  <form action={reviewPayment} className="flex gap-2">
                    <input type="hidden" name="payment_id" value={p.payment_id} />
                    <SubmitButton name="decision" value="approve" pendingText="Approving…">Approve</SubmitButton>
                    <ConfirmButton
                      kind="secondary"
                      name="decision"
                      value="discard"
                      danger
                      pendingText="Discarding…"
                      title="Discard this payment?"
                      message={`${p.client_name} will be asked to pay the ${money(p.amount)} ${p.stage} instalment again.`}
                      confirmLabel="Discard payment"
                    >
                      Discard
                    </ConfirmButton>
                  </form>
                </Td>
              </tr>
            ))}
          </Table>
          <Note>Only Finance can approve or discard a payment. Approving an Advance confirms the booking. A discarded claim, such as a bounced cheque, is re-issued to the client automatically.</Note>
        </Card>

        <Card title="Balances by booking" right={<Chip kind="mulberry">{plural(balances.length, "booking")}</Chip>}>
          <FilterForm action="/finance" defaults={{ q: "", show: "outstanding" }}>
            <Field label="Search"><Input name="q" defaultValue={q} placeholder="Search by event, client or booking ID" /></Field>
            <Field label="Balance">
              <Select name="show" defaultValue={show}>
                <option value="outstanding">Outstanding only</option>
                <option value="all">All client bookings</option>
              </Select>
            </Field>
          </FilterForm>
          <Table head={["Booking", "Event date", "Booking total", "Approved", "Balance", "Next due", ""]} empty={q ? "No bookings match this search." : "No bookings with a balance."}>
            {balances.map((b) => (
              <tr key={b.event_id}>
                <Td><span className="font-semibold">{bookingCode(b.event_id)} · {b.event_name}</span><Sub>{b.client_name} · {b.status}</Sub></Td>
                <Td>{date(b.start_at)}</Td>
                <Td>{money(b.total)}</Td>
                <Td>{money(b.paid)}</Td>
                <Td className={Number(b.balance) < 0 ? "font-semibold text-danger" : "font-semibold"}>{money(b.balance)}</Td>
                <Td>
                  {b.next_stage ? (
                    b.overdue ? <Chip kind="red">{`Overdue · ${date(b.next_due).slice(0, 6)}`}</Chip> : <>{b.next_stage}{b.next_status === "Submitted" ? " (submitted)" : ""}<Sub>{date(b.next_due)}</Sub></>
                  ) : Number(b.balance) < 0 ? "Refund owed" : "—"}
                </Td>
                <Td>
                  {(b.status === "Requested" || b.status === "Confirmed") && (
                    <ButtonLink href={`${listHref}${filter ? "&" : "?"}cancel=${b.event_id}`} kind="danger" scroll={false}>Cancel</ButtonLink>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
          <div className="flex flex-col items-start justify-between gap-3 md:flex-row md:items-center">
            <Note>Balance = booking total − approved payments + approved refunds. Only Approved payments count as money received.</Note>
            <form action={runDailyJob}>
              <ConfirmButton
                kind="secondary"
                title="Run the daily job now?"
                message="It cancels requests whose advance is overdue, confirms guest counts at the 5-day deadline and requests the payments that are due."
                confirmLabel="Run daily job"
                pendingText="Running…"
              >
                Run daily job
              </ConfirmButton>
            </form>
          </div>
        </Card>

        <Card title="Refunds to send" right={<Chip kind="red">{plural(refunds.length, "refund")}</Chip>}>
          <Table head={["Booking", "Amount", "Status", "Action"]} empty="No refunds waiting.">
            {refunds.map((r) => (
              <tr key={r.payment_id}>
                <Td><span className="font-semibold">{bookingCode(r.event_id)} · {r.event_name}</span><Sub>{r.client_name} · {r.event_status}</Sub></Td>
                <Td>{money(r.amount)}</Td>
                <Td><Chip>{r.status}</Chip></Td>
                <Td>
                  <form action={sendRefund} className="flex items-center gap-2">
                    <input type="hidden" name="payment_id" value={r.payment_id} />
                    <Select name="method" defaultValue="Bank Transfer" className="w-40">
                      {["Bank Transfer", "Cash", "Card", "Mobile Wallet"].map((m) => <option key={m}>{m}</option>)}
                    </Select>
                    <ConfirmButton
                      title="Refund sent?"
                      message={`This records that ${money(r.amount)} has been returned to ${r.client_name}. It cannot be changed afterwards.`}
                      confirmLabel="Yes, it was sent"
                    >Mark refund sent</ConfirmButton>
                  </form>
                </Td>
              </tr>
            ))}
          </Table>
        </Card>
      </Enter>

      {cancelling && (
        <Modal key={cancelling.event_id} closeHref={listHref} labelledBy="cancel-title" width={500}>
          <form action={cancelBooking} className="flex flex-col gap-3">
            <input type="hidden" name="event_id" value={cancelling.event_id} />
            <p className="eyebrow text-primary">Cancel booking</p>
            {flash?.tone === "error" && <div role="alert"><Note tone="error">{flash.text}</Note></div>}
            <h2 id="cancel-title" className="font-display text-[25px] font-bold leading-[33px]">{cancelling.event_name} · {bookingCode(cancelling.event_id)}</h2>
            <p className="text-[15px] text-muted">
              {cancelling.client_name} has paid {money(cancelling.paid)}. Every open payment request is withdrawn and the date is released. This cannot be undone.
            </p>
            <Field label="Refund to the client (PKR)" hint={`At most ${money(cancelling.paid)} — the money actually received. Leave 0 to keep the advance.`}>
              <Input type="number" name="refund" min={0} max={Number(cancelling.paid)} defaultValue={0} />
            </Field>
            <div className="flex gap-2">
              <SubmitButton kind="dangerSolid" pendingText="Cancelling…">Cancel booking</SubmitButton>
              <ModalClose kind="secondary">Keep booking</ModalClose>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
