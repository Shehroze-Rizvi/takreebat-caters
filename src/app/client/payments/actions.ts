"use server";

import { query, queryOne } from "@/lib/db";
import { attempt } from "@/lib/errors";
import { back, num, str } from "@/lib/flash";
import { requireRole } from "@/lib/session";

const METHODS = ["Bank Transfer", "Cash", "Card", "Mobile Wallet"];

/** Screen 09 · Submit Payment → sp_submit_payment (Sent → Submitted). */
export async function submitPayment(form: FormData) {
  const s = await requireRole("Client");
  const paymentId = num(form, "payment_id");
  const method = str(form, "method");
  const path = `/client/payments?booking=${num(form, "booking") ?? ""}`;
  if (!METHODS.includes(method)) return back(path, "Choose a payment method.");

  // Only the client's own payment requests can be submitted.
  const own = await queryOne(
    `SELECT 1 FROM payment p JOIN event e USING (event_id) WHERE p.payment_id = $1 AND e.client_id = $2 AND p.stage <> 'Refund'`,
    [paymentId, s.id],
  );
  if (!own) return back(path, "That payment was not found.");
  const error = await attempt(() =>
    query(`CALL sp_submit_payment($1, $2, NULLIF($3, ''))`, [paymentId, method, str(form, "reference_no")]),
  );
  return back(path, error, "Payment submitted. Finance will review it shortly.");
}
