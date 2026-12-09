"use server";

import { redirect } from "next/navigation";
import { queryOne } from "@/lib/db";
import { attempt } from "@/lib/errors";
import { back, str } from "@/lib/flash";
import { createSession, destroySession, homeFor, type Role } from "@/lib/session";

/** Screen 02A — one login for staff and clients; the account's role decides where it lands. */
export async function login(form: FormData) {
  const email = str(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email || !password) back("/login", "Enter your email and password.");

  // Passwords are checked inside PostgreSQL with pgcrypto (bcrypt).
  const staff = await queryOne<{ staff_id: number; full_name: string; role: Role }>(
    `SELECT staff_id, full_name, role FROM staff
     WHERE lower(email) = $1 AND is_active AND role <> 'Operations'
       AND password_hash = crypt($2, password_hash)`,
    [email, password],
  );
  if (staff) {
    await createSession({ kind: "staff", id: staff.staff_id, name: staff.full_name, role: staff.role });
    redirect(homeFor(staff.role));
  }

  const client = await queryOne<{ client_id: number; full_name: string }>(
    `SELECT client_id, full_name FROM client
     WHERE lower(email) = $1 AND password_hash = crypt($2, password_hash)`,
    [email, password],
  );
  if (client) {
    await createSession({ kind: "client", id: client.client_id, name: client.full_name, role: "Client" });
    redirect("/client");
  }

  back(`/login?email=${encodeURIComponent(email)}`, "That email and password do not match an account.");
}

/** Screen 02B — client self-registration. */
export async function register(form: FormData) {
  const f = {
    name: str(form, "full_name"),
    phone: str(form, "phone"),
    cnic: str(form, "cnic"),
    email: str(form, "email").toLowerCase(),
    address: str(form, "address"),
    password: String(form.get("password") ?? ""),
    confirm: String(form.get("confirm") ?? ""),
  };
  const keep = `/register?${new URLSearchParams({ full_name: f.name, phone: f.phone, cnic: f.cnic, email: f.email, address: f.address })}`;
  if (!f.name || !f.phone || !f.cnic || !f.email || !f.address) back(keep, "Please fill in every field.");
  if (!/^\d{5}-\d{7}-\d$/.test(f.cnic)) back(keep, "CNIC must be in the format 12345-1234567-1.");
  if (f.password.length < 8) back(keep, "Choose a password of at least 8 characters.");
  if (f.password !== f.confirm) back(keep, "The two passwords do not match.");

  let id: number | null = null;
  const error = await attempt(async () => {
    const row = await queryOne<{ client_id: number }>(
      `INSERT INTO client (full_name, phone, cnic, address, email, password_hash)
       VALUES ($1, $2, $3, $4, $5, crypt($6, gen_salt('bf', 10)))
       RETURNING client_id`,
      [f.name, f.phone, f.cnic, f.address, f.email, f.password],
    );
    id = row?.client_id ?? null;
  });
  if (error || !id) back(keep, error ?? "Could not create the account.");
  await createSession({ kind: "client", id: id!, name: f.name, role: "Client" });
  redirect("/client?ok=" + encodeURIComponent("Welcome! Your account is ready."));
}

export async function signOut() {
  await destroySession();
  redirect("/login");
}
