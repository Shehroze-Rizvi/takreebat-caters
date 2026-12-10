"use server";

import { query, queryOne, transaction } from "@/lib/db";
import { attempt } from "@/lib/errors";
import { back, num, str } from "@/lib/flash";
import { plural } from "@/lib/format";
import { requireRole } from "@/lib/session";

/** Screen 20 · Approve / Discard → sp_review_payment (discarded claims are re-issued). */
export async function reviewPayment(form: FormData) {
  const s = await requireRole("Finance");
  const decision = str(form, "decision");
  if (decision !== "approve" && decision !== "discard") return back("/finance", "Choose Approve or Discard.");
  const approve = decision === "approve";
  const error = await attempt(() => query(`CALL sp_review_payment($1, $2, $3)`, [num(form, "payment_id"), s.id, approve]));
  return back("/finance", error, approve ? "Payment approved." : "Payment discarded and requested again from the client.");
}

/** Refund rows: Finance sends the money, then records it (Sent → Submitted → Approved). */
export async function sendRefund(form: FormData) {
  const s = await requireRole("Finance");
  const id = num(form, "payment_id");
  const method = str(form, "method");
  const error = await attempt(() =>
    transaction(async (db) => {
      await db.query(`UPDATE payment SET status = 'Submitted', method = $2, paid_at = now() WHERE payment_id = $1 AND stage = 'Refund' AND status = 'Sent'`, [id, method]);
      await db.query(`CALL sp_review_payment($1, $2, TRUE)`, [id, s.id]);
    }),
  );
  return back("/finance", error, "Refund recorded as sent.");
}

/** Cancel with an optional refund → sp_cancel_event (refund capped at money received). */
export async function cancelBooking(form: FormData) {
  const s = await requireRole("Finance");
  const refund = num(form, "refund") ?? 0;
  const error = await attempt(() => query(`CALL sp_cancel_event($1, $2, $3)`, [num(form, "event_id"), s.id, refund]));
  return back(error ? `/finance?cancel=${num(form, "event_id")}` : "/finance", error, refund > 0 ? "Booking cancelled. The refund is listed under Refunds to send." : "Booking cancelled.");
}

/** Runs sp_daily_job now (normally scheduled once a day). */
export async function runDailyJob() {
  const s = await requireRole("Finance");
  let summary = "";
  const error = await attempt(async () => {
    const r = await queryOne<{ p_cancelled: number; p_guests_confirmed: number; p_payments_requested: number }>(`CALL sp_daily_job($1)`, [s.id]);
    summary = `Daily job done: ${plural(r?.p_cancelled ?? 0, "overdue request")} cancelled, ${plural(r?.p_guests_confirmed ?? 0, "guest count")} confirmed, ${plural(r?.p_payments_requested ?? 0, "payment")} requested.`;
  });
  return back("/finance", error, summary);
}
