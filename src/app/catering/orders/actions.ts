"use server";

import { query } from "@/lib/db";
import { attempt } from "@/lib/errors";
import { back, num, str } from "@/lib/flash";
import { requireRole } from "@/lib/session";

const path = (form: FormData) => `/catering/orders/${num(form, "order_id")}`;

export async function assignMe(form: FormData) {
  const s = await requireRole("Catering Manager");
  const error = await attempt(() =>
    query(`UPDATE catering_order SET catering_manager_id = $2 WHERE order_id = $1 AND catering_manager_id IS NULL`, [num(form, "order_id"), s.id]),
  );
  return back(path(form), error, "You are now the catering manager for this order.");
}

/** Trigger T3 (prep gate) and the CHECK decide whether cooking may start. */
export async function startPreparation(form: FormData) {
  await requireRole("Catering Manager");
  const error = await attempt(() => query(`UPDATE catering_order SET prep_status = 'In Preparation' WHERE order_id = $1`, [num(form, "order_id")]));
  return back(path(form), error, "Preparation started. The menu is now locked.");
}

export async function markServed(form: FormData) {
  await requireRole("Catering Manager");
  const error = await attempt(() => query(`UPDATE catering_order SET prep_status = 'Served' WHERE order_id = $1`, [num(form, "order_id")]));
  return back(path(form), error, "Marked as served.");
}

export async function saveVendor(form: FormData) {
  await requireRole("Catering Manager");
  const vendor = num(form, "vendor_id");
  const cost = num(form, "vendor_cost");
  if (vendor && cost === null) return back(path(form), "Enter what Takreebat pays the vendor.");
  const error = await attempt(() =>
    query(`UPDATE order_item SET vendor_id = $3, vendor_cost = $4 WHERE order_id = $1 AND item_id = $2`, [
      num(form, "order_id"), num(form, "item_id"), vendor, vendor ? cost : null,
    ]),
  );
  return back(path(form), error, vendor ? "Vendor saved." : "Counter set to the in-house kitchen.");
}

export async function addExpense(form: FormData) {
  const s = await requireRole("Catering Manager");
  const error = await attempt(() =>
    query(
      `INSERT INTO expense (event_id, category, description, amount, expense_date, recorded_by)
       SELECT event_id, $2, NULLIF($3, ''), $4, $5::date, $6 FROM catering_order WHERE order_id = $1`,
      [num(form, "order_id"), str(form, "category"), str(form, "description"), num(form, "amount"), str(form, "expense_date"), s.id],
    ),
  );
  return back(path(form), error, "Expense recorded.");
}
