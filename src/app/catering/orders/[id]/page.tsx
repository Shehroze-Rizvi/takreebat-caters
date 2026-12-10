import { notFound } from "next/navigation";
import { ConfirmButton, SubmitButton } from "@/components/form-bits";
import { Enter } from "@/components/enter";
import { Card, Chip, Fact, Field, Input, Note, PageHeading, Select, Table, Td } from "@/components/ui";
import { query, queryOne } from "@/lib/db";
import { bookingCode, date, dateTime, longDate, money, shortDate, time, todayPk } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { addExpense, assignMe, markServed, saveVendor, startPreparation } from "../actions";

type O = {
  order_id: number; event_id: number; event_name: string; event_type: string; status: string; start_at: string; location: string;
  menu: string | null; guests: number; prep_status: string; event_manager: string | null; catering_manager: string | null;
  catering_manager_id: number | null; menu_confirmed_at: string | null; guests_confirmed_at: string | null; menu_deadline: string;
  billed_guests: number; buffer_pct: string; client_id: number | null; advance_approved: string | null;
};

// Screen 17 · Order details — Catering Manager
export const metadata = { title: "Order details" };

export default async function OrderDetails({ params }: PageProps<"/catering/orders/[id]">) {
  await requireRole("Catering Manager");
  const { id } = await params;
  const orderId = Number(id);
  if (!Number.isInteger(orderId)) notFound();

  const o = await queryOne<O>(
    `SELECT co.order_id, o.event_id, o.event_name, o.event_type, o.status, o.start_at, o.location, o.menu, o.guests, co.prep_status,
            o.event_manager, o.catering_manager, co.catering_manager_id, co.menu_confirmed_at, co.guests_confirmed_at, o.menu_deadline,
            b.billed_guests, b.buffer_pct, o.client_id,
            (SELECT MAX(reviewed_at) FROM payment p WHERE p.event_id = o.event_id AND p.stage = 'Advance' AND p.status = 'Approved') AS advance_approved
     FROM catering_order co JOIN v_event_overview o USING (event_id) JOIN v_event_bill b USING (event_id)
     WHERE co.order_id = $1`,
    [orderId],
  );
  if (!o) notFound();

  const [lines, vendors, unpaid, expenses] = await Promise.all([
    query<{ item_id: number; item_name: string; category: string; unit_price: string | null; vendor_id: number | null; vendor_cost: string | null }>(
      `SELECT oi.item_id, mi.item_name, mi.category, oi.unit_price, oi.vendor_id, oi.vendor_cost
       FROM order_item oi JOIN menu_item mi USING (item_id) WHERE oi.order_id = $1
       ORDER BY array_position(ARRAY['Starter','Main','Dessert','Live Counter'], mi.category::text), mi.item_name`,
      [orderId],
    ),
    query<{ vendor_id: number; vendor_name: string; speciality: string }>(`SELECT vendor_id, vendor_name, speciality FROM vendor WHERE is_active ORDER BY vendor_name`),
    query<{ stage: string; amount: string; status: string }>(
      `SELECT stage, amount, status FROM payment WHERE event_id = $1
       AND stage IN ('Advance','Guest Confirmation','Change Advance') AND status IN ('Sent','Submitted') ORDER BY payment_id`,
      [o.event_id],
    ),
    query<{ expense_id: number; category: string; description: string | null; amount: string; expense_date: string; recorded_by: string }>(
      `SELECT x.expense_id, x.category, x.description, x.amount, x.expense_date, s.full_name AS recorded_by
       FROM expense x JOIN staff s ON s.staff_id = x.recorded_by WHERE x.event_id = $1 ORDER BY x.expense_date, x.expense_id`,
      [o.event_id],
    ),
  ]);

  const checks = [
    { ok: o.status === "Confirmed", title: "Event confirmed", sub: o.status === "Confirmed" ? (o.advance_approved ? `Advance approved by Finance on ${shortDate(o.advance_approved)}` : "Takreebat event") : `Booking is ${o.status}` },
    { ok: !!o.menu_confirmed_at, title: "Menu confirmed", sub: o.menu_confirmed_at ? `${dateTime(o.menu_confirmed_at)} · deadline ${dateTime(o.menu_deadline)}` : `Due by ${dateTime(o.menu_deadline)}` },
    { ok: !!o.guests_confirmed_at, title: "Guest count confirmed", sub: o.guests_confirmed_at ? `${o.guests} guests · ${dateTime(o.guests_confirmed_at)}` : "The client has not confirmed the guest count yet" },
    { ok: !!o.catering_manager_id, title: "Catering manager assigned", sub: o.catering_manager ?? "Nobody yet" },
    { ok: unpaid.length === 0, title: "Payments approved", sub: unpaid.length ? unpaid.map((u) => `${u.stage} of ${money(u.amount)} is ${u.status === "Sent" ? "not yet paid" : "awaiting Finance"}`).join(" · ") : o.client_id ? "Every requested payment is approved" : "No client payments for public events" },
  ];
  const ready = checks.every((c) => c.ok);
  const locked = o.prep_status !== "Not Started";
  const dishCount = lines.filter((l) => l.category !== "Live Counter").length;
  const counters = lines.filter((l) => l.category === "Live Counter");
  const vendorCost = lines.reduce((t, l) => t + Number(l.vendor_cost ?? 0), 0);
  const expenseTotal = expenses.reduce((t, x) => t + Number(x.amount), 0);

  return (
    <>
      <PageHeading eyebrow="Catering Manager" title="Order details" subtitle={`${o.event_name} • ${longDate(o.start_at)}`} />
      <Enter>
        <Card title={`Order ${bookingCode(o.event_id)}`} right={<Chip>{o.prep_status}</Chip>}>
          <p className="text-[15px]">{o.event_type} · {o.location} · {time(o.start_at)} PKT · {o.menu} · Event manager: {o.event_manager ?? "not assigned"}</p>
          <div className="grid gap-3 md:grid-cols-3">
            <Fact label="Guests" value={o.guests} sub={o.guests_confirmed_at ? `Confirmed on ${shortDate(o.guests_confirmed_at)}` : "Not confirmed yet"} />
            <Fact label="Portions to cook" value={o.billed_guests} sub={`${o.guests} guests + ${Number(o.buffer_pct)}% buffer`} />
            <Fact label="Menu" value={`${dishCount} dishes${counters.length ? ` + ${counters.length} counter${counters.length > 1 ? "s" : ""}` : ""}`} sub={o.menu_confirmed_at ? `Confirmed on ${shortDate(o.menu_confirmed_at)}` : "Not confirmed yet"} />
          </div>
        </Card>

        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
          <Card title="Preparation checklist" right={<Chip kind={ready ? "green" : "amber"}>{`${checks.filter((c) => c.ok).length} of ${checks.length} ready`}</Chip>}>
            {checks.map((c) => (
              <div key={c.title} className="flex items-center gap-3 py-1">
                <span className="flex w-[66px] shrink-0"><Chip kind={c.ok ? "green" : "red"}>{c.ok ? "Done" : "Waiting"}</Chip></span>
                <div>
                  <p className="text-[13px] font-semibold">{c.title}</p>
                  <p className="text-xs text-muted">{c.sub}</p>
                </div>
              </div>
            ))}
            {o.prep_status === "Not Started" && !ready && <Note tone="error">Preparation cannot start until every item above is done.</Note>}
            {o.prep_status === "Served" && <Note tone="success">Food served.</Note>}
            <div className="flex flex-wrap gap-2">
              {!o.catering_manager_id && o.status !== "Cancelled" && (
                <form action={assignMe}><input type="hidden" name="order_id" value={o.order_id} /><SubmitButton kind="secondary">Assign to me</SubmitButton></form>
              )}
              {o.prep_status === "Not Started" && (
                <form action={startPreparation}>
                  <input type="hidden" name="order_id" value={o.order_id} />
                  <ConfirmButton
                    disabled={!ready}
                    title="Start cooking?"
                    message={`The kitchen will prepare ${o.billed_guests} portions. The menu and package are locked from here on.`}
                    confirmLabel="Start preparation"
                    pendingText="Starting…"
                  >
                    {ready ? "Start preparation" : "Start preparation · blocked"}
                  </ConfirmButton>
                </form>
              )}
              {o.prep_status !== "Served" && (
                <form action={markServed}>
                  <input type="hidden" name="order_id" value={o.order_id} />
                  <SubmitButton kind="secondary" disabled={o.prep_status !== "In Preparation"}>Mark served</SubmitButton>
                </form>
              )}
            </div>
          </Card>

          <Card title={`Menu · ${o.menu}`} right={<Chip kind="mulberry">{locked ? "Locked: cooking started" : "Locks when cooking starts"}</Chip>}>
            {["Starter", "Main", "Dessert"].map((cat) => {
              const ls = lines.filter((l) => l.category === cat);
              return ls.length ? (
                <div key={cat} className="flex gap-3 rounded-md bg-tint px-2.5 py-1.5 text-[13px]">
                  <span className="w-20 shrink-0 font-semibold text-muted">{cat === "Main" ? "Mains" : cat + "s"}</span>
                  <span>{ls.map((l) => l.item_name).join(" · ")}</span>
                </div>
              ) : null;
            })}
            {counters.map((c) => (
              <form key={c.item_id} action={saveVendor} className="flex flex-col gap-2 rounded-lg border border-line p-2.5">
                <input type="hidden" name="order_id" value={o.order_id} />
                <input type="hidden" name="item_id" value={c.item_id} />
                <p className="text-[13px] font-semibold">Live counter · {c.item_name}</p>
                <p className="text-xs text-muted">Flat fee charged to client: {money(c.unit_price)}</p>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <Field label="Outside vendor">
                    <Select name="vendor_id" defaultValue={c.vendor_id ?? ""} disabled={locked}>
                      <option value="">In-house kitchen</option>
                      {vendors.map((v) => <option key={v.vendor_id} value={v.vendor_id}>{v.vendor_name} · {v.speciality}</option>)}
                    </Select>
                  </Field>
                  <Field label="Vendor cost"><Input type="number" name="vendor_cost" min={0} defaultValue={c.vendor_cost ? Number(c.vendor_cost) : ""} disabled={locked} placeholder="PKR" /></Field>
                  <SubmitButton kind="secondary" disabled={locked}>Save vendor</SubmitButton>
                </div>
              </form>
            ))}
            <Note>Dishes from the in-house kitchen have no vendor. The event manager rates the vendor after the event.</Note>
          </Card>
        </div>

        <Card title="Expenses" right={<Chip kind="mulberry">{`${money(expenseTotal + vendorCost)} recorded incl. vendors`}</Chip>}>
          <Table head={["Category", "Description", "Amount", "Date", "Recorded by"]} empty="No expenses recorded yet.">
            {expenses.map((x) => (
              <tr key={x.expense_id}>
                <Td><Chip kind={x.category === "Loss" ? "red" : "neutral"}>{x.category}</Chip></Td>
                <Td>{x.description ?? "—"}</Td>
                <Td>{money(x.amount)}</Td>
                <Td>{date(x.expense_date)}</Td>
                <Td>{x.recorded_by}</Td>
              </tr>
            ))}
          </Table>
          <form action={addExpense} className="flex flex-col gap-3 md:flex-row md:items-end">
            <input type="hidden" name="order_id" value={o.order_id} />
            <Field label="Category">
              <Select name="category" defaultValue="Ingredients">
                {["Ingredients", "Staff Wages", "Transport", "Equipment", "Loss", "Other"].map((c) => <option key={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label="Description"><Input name="description" placeholder="e.g. Meat, rice and spices" /></Field>
            <Field label="Amount"><Input type="number" name="amount" min={1} required placeholder="PKR" /></Field>
            <Field label="Date"><Input type="date" name="expense_date" defaultValue={todayPk()} required /></Field>
            <SubmitButton>Add expense</SubmitButton>
          </form>
          <Note>Expenses and losses (spoiled food, breakage) feed the profit report. Vendor costs are recorded on the live counters above.</Note>
        </Card>
      </Enter>
    </>
  );
}
