import { ConfirmButton, SubmitButton } from "@/components/form-bits";
import { Modal, ModalClose } from "@/components/modal";
import { Field, Input, Note } from "@/components/ui";
import { queryOne } from "@/lib/db";
import { bookingCode, longDate, money, shortDate, time } from "@/lib/format";
import { acceptRequest, declineRequest } from "./actions";

type Req = {
  event_id: number; event_name: string; event_type: string; start_at: string; end_at: string; location: string;
  client_name: string; client_phone: string; guests: number; menu: string | null; total: string; created_at: string;
  booking_fee: string | null; venue_id: number | null;
};

// Screen 13B · Review request dialog
export async function ReviewDialog({ eventId, closeHref, error }: { eventId: number; closeHref: string; error: string | null }) {
  const r = await queryOne<Req>(
    `SELECT o.event_id, o.event_name, o.event_type, o.start_at, o.end_at, o.location, o.client_name, o.client_phone,
            o.guests, o.menu, o.total, e.created_at, e.booking_fee, e.venue_id
     FROM v_event_overview o JOIN event e USING (event_id)
     WHERE o.event_id = $1 AND o.status = 'Requested' AND o.event_manager_id IS NULL`,
    [eventId],
  );
  if (!r) return null;
  const dishes = await queryOne<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM order_item oi JOIN catering_order co USING (order_id) JOIN menu_item mi USING (item_id)
     WHERE co.event_id = $1 AND mi.category <> 'Live Counter'`,
    [eventId],
  );

  return (
    <Modal closeHref={closeHref} labelledBy="review-title">
      <div className="flex flex-col gap-3">
        <p className="eyebrow text-primary">Review request</p>
        {error && <div role="alert"><Note tone="error">{error}</Note></div>}
        <h2 id="review-title" className="font-display text-[25px] font-bold leading-[33px]">{r.event_name} · {bookingCode(r.event_id)}</h2>
        <p className="text-[15px] text-muted">
          {r.event_type} · {longDate(r.start_at)} · {time(r.start_at)} PKT · {r.guests} guests · {r.menu ? `${r.menu} (${dishes?.n ?? 0} dishes)` : "no catering"} ·
          requested by {r.client_name} ({r.client_phone}) on {shortDate(r.created_at)}.
        </p>
        <Note tone="success">
          {r.venue_id
            ? `Venue check: ${r.location} is held for this booking on ${shortDate(r.start_at)} and no other active event can take that date.`
            : `Venue check: no venue needed, delivery to ${r.location}.`}
        </Note>
        <form action={acceptRequest} className="flex flex-col gap-3">
          <input type="hidden" name="event_id" value={r.event_id} />
          <Field
            label={r.event_type === "Catering Only" ? "Standalone service charge (PKR)" : "Booking fee (PKR)"}
            hint={`Current estimate for the whole booking: ${money(r.total)}. The 30% Advance is calculated from the final figure.`}
          >
            <Input type="number" name="booking_fee" min={0} step="1" defaultValue={Number(r.booking_fee ?? 0)} />
          </Field>
          <Note>
            Accepting makes you the event manager and sends the 30% Advance to the client. The booking is confirmed when Finance approves that payment.
          </Note>
          <div className="flex flex-wrap gap-2">
            <SubmitButton name="intent" value="accept" pendingText="Accepting…">Accept &amp; request Advance</SubmitButton>
            <ConfirmButton kind="secondary" formAction={declineRequest} formNoValidate danger pendingText="Declining…" title="Decline this request?" message={`${r.client_name}’s booking will be cancelled and the date released. This cannot be undone.`} confirmLabel="Decline request">
              Decline request
            </ConfirmButton>
            <ModalClose kind="quiet">Close</ModalClose>
          </div>
        </form>
      </div>
    </Modal>
  );
}
