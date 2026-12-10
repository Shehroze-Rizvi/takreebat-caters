import { money } from "@/lib/format";
import "server-only";

// Turns PostgreSQL errors into messages a user can act on. The database's own
// triggers and procedures already raise readable messages (CONSTRAINT = their
// name, e.g. trg_prep_gate); table constraints get a sentence here.
const MESSAGES: Record<string, string> = {
  uq_event_venue_date: "That venue is already booked for another event on this date.",
  uq_client_cnic: "An account with this CNIC already exists.",
  uq_client_email: "This email is already registered. Try logging in instead.",
  uq_staff_email: "This email is already used by a staff account.",
  chk_client_cnic: "CNIC must be in the format 12345-1234567-1.",
  chk_client_login: "An email is required to create a login.",
  chk_event_times: "The end time must be after the start time.",
  chk_event_fields: "Some details required for this type of event are missing.",
  chk_event_guests: "The guest limit must be more than zero.",
  chk_event_manager: "An event manager must be assigned first.",
  chk_event_feedback: "Feedback can only be given once the event is completed.",
  chk_event_rating: "Ratings go from 1 to 5.",
  chk_order_guests: "The guest count must be more than zero.",
  chk_order_prep_gate: "Confirm the menu and the guest count and assign a catering manager before cooking starts.",
  chk_item_vendor_cost: "Enter the vendor cost together with the vendor.",
  chk_payment_paid: "Choose how the payment was made.",
  chk_payment_amount: "The amount must be more than zero.",
  uq_payment_event_stage: "This instalment has already been requested.",
  uq_attendee_ticket: "That ticket number is already used.",
  uq_attendee_qr: "That QR code is already used.",
  chk_attendee_ticket: "A ticket needs both a number and the price paid.",
  pk_event_staff: "This staff member is already assigned to the event.",
  pk_order_item: "That dish is already on the menu.",
  chk_expense_amount: "The amount must be more than zero.",
};

// Trigger messages that mention columns or row numbers, reworded for people.
const REWORD: [RegExp, string][] = [
  [/^max_guests (\d+) exceeds the venue capacity of (\d+)$/, "This venue holds up to $2 guests, so $1 is too many."],
  [/^max_guests (\d+) is below the (\d+) guests already booked$/, "$2 guests are already booked, so the limit cannot go down to $1."],
  [/^guest_count (\d+) exceeds the event limit of (\d+).*$/, "The event is limited to $2 guests, so $1 is too many. Raise the guest limit first."],
  [/^Event \d+ is full \((\d+) of (\d+) places taken\)$/, "The event is full: all $2 places are taken."],
  [/^Confirmed menu of order \d+ must have exactly (.+) \(has (\d+), (\d+), (\d+)\)$/, "The menu must have exactly $1. It has $2, $3 and $4 now."],
  [/^Order \d+ has (.+); (\w+) allows at most (\d+), (\d+), (\d+), (\d+)$/, "The $2 package allows up to $3 starters, $4 mains, $5 desserts and $6 live counters. This change would make it $1."],
  [/^Confirmed custom menu of order \d+ has no dishes$/, "Choose at least one dish before confirming the menu."],
  [/^Payment \d+ is not waiting for payment.*$/, "This payment has already been submitted or withdrawn."],
  [/^Payment \d+ is not waiting for review.*$/, "This payment has already been reviewed."],
  [/^Event \d+ still has ([\d.]+) outstanding.*$/, "PKR $1 is still owed, so the event cannot be completed yet."],
  [/^Event \d+ ends at .*$/, "The event has not ended yet, so it cannot be completed."],
  [/^Event \d+ cannot be cancelled.*$/, "This booking can no longer be cancelled."],
  [/^Refund ([\d.]+) is more than the ([\d.]+) actually received$/, "The refund cannot be more than the PKR $2 received."],
  [/^Order \d+ can no longer be changed.*$/, "This booking can no longer be changed."],
  [/^Event \d+ is (\w+) or already over; no new attendees$/, "This event is over or cancelled, so nobody can be added."],
];

function reword(message: string): string {
  for (const [pattern, text] of REWORD) if (pattern.test(message)) return message.replace(pattern, text).replace(/PKR ([\d.]+\d)/g, (_, n) => money(n));
  return message;
}

type PgError = { code?: string; constraint?: string; message?: string };

export function friendlyError(err: unknown): string {
  const e = (err ?? {}) as PgError;
  if (e.constraint && MESSAGES[e.constraint]) return MESSAGES[e.constraint];
  if (e.constraint && /^(trg_|sp_|fn_)/.test(e.constraint) && e.message) return reword(e.message);
  if (e.code === "P0001" && e.message) return e.message; // RAISE EXCEPTION without a constraint
  if (e.code === "23514" || e.code === "23505" || e.code === "23503") {
    return `This change breaks a booking rule${e.constraint ? ` (${e.constraint})` : ""}.`;
  }
  if (e.code === "22007" || e.code === "22P02" || e.code === "22008") return "Please check the dates and numbers you entered.";
  console.error(err);
  return "Something went wrong. Please try again.";
}

/** Runs a database call and returns an error message instead of throwing. */
export async function attempt(fn: () => Promise<unknown>): Promise<string | null> {
  try {
    await fn();
    return null;
  } catch (err) {
    return friendlyError(err);
  }
}
