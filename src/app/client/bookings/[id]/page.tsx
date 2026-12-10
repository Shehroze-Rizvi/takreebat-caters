import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton, SubmitButton } from "@/components/form-bits";
import { Modal, ModalClose } from "@/components/modal";
import { Enter } from "@/components/enter";
import { ButtonLink, Card, Chip, Disclosure, Field, Input, Note, PageHeading, RatingBoxes, Select, Textarea } from "@/components/ui";
import { query, queryOne } from "@/lib/db";
import { bookingCode, countdown, dateTime, longDate, money, shortDate, time } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { changeGuests, confirmGuests, confirmMenu, rateEvent, swapDish } from "./actions";

type Overview = {
  event_id: number; event_name: string; event_type: string; status: string; start_at: string; end_at: string;
  location: string; order_id: number | null; menu: string | null; guests: number; menu_confirmed: boolean | null;
  guests_confirmed: boolean | null; prep_status: string | null; menu_deadline: string | null; guest_deadline: string;
  total: string; paid: string; refunded: string; balance: string; discount_pct: string; client_rating: number | null; client_feedback: string | null;
};
type Bill = { booking_fee: string; billed_guests: number; buffer_pct: string | null; food_rate: string; food_cost: string; live_counter_total: string; discount_amount: string; service_charges: string; total: string; package_id: number | null };
type Line = { item_id: number; item_name: string; category: string; unit_price: string | null };

// Screen 08 · Booking details
export const metadata = { title: "Booking details" };

export default async function BookingDetails({ params, searchParams }: PageProps<"/client/bookings/[id]">) {
  const s = await requireRole("Client");
  const { id } = await params;
  const sp = await searchParams;
  const eventId = Number(id);
  if (!Number.isInteger(eventId)) notFound();

  const o = await queryOne<Overview>(`SELECT * FROM v_event_overview WHERE event_id = $1 AND client_id = $2`, [eventId, s.id]);
  if (!o) notFound();

  const [bill, lines, history, catalog] = await Promise.all([
    queryOne<Bill>(`SELECT * FROM v_event_bill WHERE event_id = $1`, [eventId]),
    query<Line>(
      `SELECT oi.item_id, mi.item_name, mi.category, oi.unit_price FROM order_item oi JOIN menu_item mi USING (item_id)
       WHERE oi.order_id = $1 ORDER BY array_position(ARRAY['Starter','Main','Dessert','Live Counter'], mi.category::text), mi.item_name`,
      [o.order_id ?? 0],
    ),
    query<{ ts: string; what: string }>(
      `SELECT ts, what FROM (
         SELECT created_at AS ts, 'Booking request submitted' AS what FROM event WHERE event_id = $1
         UNION ALL SELECT reviewed_at, 'Advance approved — booking confirmed' FROM payment
           WHERE event_id = $1 AND stage = 'Advance' AND status = 'Approved'
         UNION ALL SELECT reviewed_at, stage || ' payment of Rs ' || to_char(amount, 'FM999,999,990') || ' approved' FROM payment
           WHERE event_id = $1 AND stage <> 'Advance' AND status = 'Approved'
         UNION ALL SELECT menu_confirmed_at, 'Menu confirmed' FROM catering_order WHERE event_id = $1 AND menu_confirmed_at IS NOT NULL
         UNION ALL SELECT guests_confirmed_at, 'Guest count confirmed' FROM catering_order WHERE event_id = $1 AND guests_confirmed_at IS NOT NULL
         UNION ALL SELECT oc.requested_at,
           CASE WHEN oc.change_type = 'Guest Count'
                THEN 'Guest count updated from ' || oc.old_guest_count || ' to ' || oc.new_guest_count
                     || CASE WHEN oc.service_charge > 0 THEN ' (service charge Rs ' || to_char(oc.service_charge, 'FM999,999,990') || ')' ELSE '' END
                ELSE 'Menu changed — ' || COALESCE(oc.description, '') END
           FROM order_change oc JOIN catering_order co USING (order_id) WHERE co.event_id = $1
       ) h ORDER BY ts DESC LIMIT 12`,
      [eventId],
    ),
    query<{ item_id: number; item_name: string; category: string }>(
      `SELECT item_id, item_name, category FROM menu_item WHERE is_active ORDER BY category, item_name`,
    ),
  ]);

  const active = o.status === "Requested" || o.status === "Confirmed";
  const locked = o.prep_status !== null && o.prep_status !== "Not Started";
  const guestCd = countdown(o.guest_deadline);
  const menuCd = o.menu_deadline ? countdown(o.menu_deadline) : null;
  const byCat = (cat: string) => lines.filter((l) => l.category === cat);

  return (
    <>
      <PageHeading eyebrow="Client" title="Booking details" subtitle={`${o.event_name} • ${longDate(o.start_at)}`} />
      {sp.submitted && (
        <Modal closeHref={`/client/bookings/${o.event_id}`} labelledBy="submitted-title" width={500}>
          <div className="flex flex-col gap-3">
            <p className="eyebrow text-primary">Booking request</p>
            <h2 id="submitted-title" className="font-display text-[25px] font-bold leading-[33px]">Booking request submitted</h2>
            <p className="text-[15px] text-muted">
              {o.event_type === "Private" ? "Your date is held at the venue. " : ""}An event manager will review the request and send the 30% advance payment request.
            </p>
            <div className="flex gap-2">
              <ButtonLink href="/client">Back to dashboard</ButtonLink>
              <ModalClose kind="secondary">View booking</ModalClose>
            </div>
          </div>
        </Modal>
      )}

      <Enter>
        <Card title={`Booking ${bookingCode(o.event_id)}`} right={<Chip>{o.status}</Chip>}>
          <p className="text-[15px]">
            {o.event_type} · {o.location} · {time(o.start_at)} PKT · {o.guests} guests · {o.menu ?? "No catering"}
          </p>
        </Card>

        {o.order_id && active && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Card title="Guest count confirmation">
              {o.guests_confirmed ? (
                <p className="num font-display text-[25px] font-bold leading-[33px]">Confirmed · {o.guests} guests</p>
              ) : (
                <p className="num font-display text-[25px] font-bold leading-[33px]">{guestCd.label}</p>
              )}
              <p className="text-[13px] text-muted">{dateTime(o.guest_deadline)} PKT · 5 days before event</p>
              <div className="flex flex-wrap gap-2">
                {!o.guests_confirmed && (
                  <form action={confirmGuests}>
                    <input type="hidden" name="event_id" value={o.event_id} />
                    <ConfirmButton
                      title={`Confirm ${o.guests} guests?`}
                      message="After this the count can only go up. Your next instalment brings payments to 80% of the booking total."
                      confirmLabel={`Confirm ${o.guests} guests`}
                      pendingText="Confirming…"
                    >
                      Confirm Guest Count
                    </ConfirmButton>
                  </form>
                )}
                {!locked && o.prep_status !== "Served" && (
                  <Disclosure label="Change Guest Count">
                    <form action={changeGuests} className="flex items-end gap-3">
                      <input type="hidden" name="event_id" value={o.event_id} />
                      <Field label="New guest count"><Input key={`${o.guests}-${o.guests_confirmed}`} type="number" name="guests" min={o.guests_confirmed ? o.guests + 1 : 1} defaultValue={o.guests_confirmed ? o.guests + 1 : o.guests} required /></Field>
                      <SubmitButton>Save</SubmitButton>
                    </form>
                    <div className="mt-2"><Note>
                      {o.guests_confirmed
                        ? "After confirmation the count can only go up. Each added guest is charged per head plus a 15% service charge."
                        : "You can change the count freely until you confirm it."}
                      {guestCd.passed ? " The 5-day deadline has passed, so 30% of the increase is due today." : ""}
                    </Note></div>
                  </Disclosure>
                )}
              </div>
            </Card>
            <Card title="Menu confirmation">
              <p className="num font-display text-[25px] font-bold leading-[33px]">{o.menu_confirmed ? "Menu confirmed" : menuCd?.label}</p>
              <p className="text-[13px] text-muted">{o.menu_deadline && `${dateTime(o.menu_deadline)} PKT · 72 hours before event`}</p>
              {!o.menu_confirmed && (
                <form action={confirmMenu}>
                  <input type="hidden" name="event_id" value={o.event_id} />
                  <ConfirmButton
                    title="Confirm this menu?"
                    message={lines.length ? lines.map((l) => l.item_name).join(", ") + "." : "No dishes have been chosen yet."}
                    confirmLabel="Confirm menu"
                    pendingText="Confirming…"
                  >
                    Confirm Menu
                  </ConfirmButton>
                </form>
              )}
              {locked && <Note>The kitchen has started cooking, so the menu is locked.</Note>}
            </Card>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {o.order_id && (
            <Card title={`Your menu · ${o.menu}`}>
              {["Starter", "Main", "Dessert", "Live Counter"].map((cat) =>
                byCat(cat).length ? (
                  <div key={cat} className="flex gap-3 rounded-md bg-tint px-2.5 py-1.5 text-[13px]">
                    <span className="w-24 shrink-0 font-semibold text-muted">{cat === "Live Counter" ? "Live counters" : cat + "s"}</span>
                    <span>{byCat(cat).map((l) => l.item_name + (l.category === "Live Counter" ? ` (${money(l.unit_price)} flat)` : "")).join(" · ")}</span>
                  </div>
                ) : null,
              )}
              {active && !locked && (
                <Disclosure label="Change menu">
                  <form action={swapDish} className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <input type="hidden" name="event_id" value={o.event_id} />
                    <Field label="Remove">
                      <Select name="remove" defaultValue="">
                        <option value="">Nothing</option>
                        {lines.map((l) => <option key={l.item_id} value={l.item_id}>{l.item_name}</option>)}
                      </Select>
                    </Field>
                    <Field label="Add">
                      <Select name="add" defaultValue="">
                        <option value="">Nothing</option>
                        {catalog.filter((c) => !lines.some((l) => l.item_id === c.item_id)).map((c) => (
                          <option key={c.item_id} value={c.item_id}>{c.category} · {c.item_name}</option>
                        ))}
                      </Select>
                    </Field>
                    <SubmitButton>Save change</SubmitButton>
                  </form>
                  <div className="mt-2"><Note>Swap a dish for one of the same category to keep the package counts. Changes after the 72-hour deadline need 30% of any increase paid today.</Note></div>
                </Disclosure>
              )}
            </Card>
          )}
          {bill && (
            <Card title="Bill and balance" right={<Link href={`/client/payments?booking=${o.event_id}`} className="text-[13px] font-semibold text-primary hover:underline">My payments →</Link>}>
              <dl className="num flex flex-col text-[13px]">
                <BillRow label="Booking fee" value={money(bill.booking_fee)} />
                {o.order_id && <BillRow label={`Food · ${bill.billed_guests} portions (${o.guests} guests + ${Number(bill.buffer_pct)}% buffer) × ${money(bill.food_rate)}`} value={money(bill.food_cost)} />}
                {Number(bill.live_counter_total) > 0 && <BillRow label="Live counters" value={money(bill.live_counter_total)} />}
                {Number(bill.discount_amount) > 0 && <BillRow label={`Repeat-client discount · ${Number(o.discount_pct)}%`} value={`− ${money(bill.discount_amount)}`} />}
                {Number(bill.service_charges) > 0 && <BillRow label="Service charges (guests added after confirmation)" value={money(bill.service_charges)} />}
                <BillRow label="Booking total" value={money(o.total)} strong />
                <BillRow label="Approved payments" value={money(o.paid)} />
                {Number(o.refunded) > 0 && <BillRow label="Refunded" value={money(o.refunded)} />}
                <BillRow label="Balance" value={money(o.balance)} strong />
              </dl>
            </Card>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Card title="Change history">
            <ul className="flex flex-col gap-2">
              {history.map((h, i) => (
                <li key={i} className="flex items-start gap-3 text-[13px] leading-6">
                  <Chip kind="mulberry">{shortDate(h.ts)}</Chip>
                  <span>{h.what}.</span>
                </li>
              ))}
            </ul>
          </Card>
          {o.status === "Completed" && (
            <Card title="Your feedback">
              {o.client_rating ? (
                <>
                  <RatingBoxes value={o.client_rating} />
                  {o.client_feedback && <p className="text-[13px] text-muted">“{o.client_feedback}”</p>}
                  <p className="text-[13px] text-muted">Thank you for rating our service.</p>
                </>
              ) : (
                <form action={rateEvent} className="flex flex-col gap-3">
                  <input type="hidden" name="event_id" value={o.event_id} />
                  <fieldset className="flex gap-2">
                    <legend className="mb-1 text-xs font-semibold">How was our service?</legend>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <label key={n} className="cursor-pointer">
                        <input type="radio" name="rating" value={n} required className="peer sr-only" />
                        <span className="flex h-9 w-9 items-center justify-center rounded bg-[#f8f0e9] text-sm font-semibold text-muted transition-colors duration-150 hover:bg-[#eddcd6] peer-checked:bg-primary peer-checked:text-on-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary">{n}</span>
                      </label>
                    ))}
                  </fieldset>
                  <Field label="Comments (optional)"><Textarea name="feedback" maxLength={1000} placeholder="What went well, what could be better?" /></Field>
                  <SubmitButton className="w-fit">Submit feedback</SubmitButton>
                </form>
              )}
            </Card>
          )}
          {o.status === "Cancelled" && (
            <Card title="Cancelled"><Note>This booking was cancelled. Any refund appears under My payments.</Note></Card>
          )}
        </div>
      </Enter>
    </>
  );
}

function BillRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={strong ? "mt-1 flex justify-between gap-4 rounded bg-[#eddcd6] px-2.5 py-2 font-semibold" : "flex justify-between gap-4 rounded px-2.5 py-1.5 odd:bg-[#f9f1ed]"}>
      <dt>{label}</dt>
      <dd className="whitespace-nowrap">{value}</dd>
    </div>
  );
}
