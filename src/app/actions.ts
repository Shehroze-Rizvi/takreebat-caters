"use server";

import { queryOne } from "@/lib/db";
import { attempt } from "@/lib/errors";
import { go, goWith, str } from "@/lib/flash";
import type { FormState } from "@/lib/form-state";
import { createSession, destroySession, homeFor, type Role } from "@/lib/session";

/** Screen 02A — one login for staff and clients; the account's role decides where it lands. */
export async function login(_: FormState, form: FormData): Promise<FormState> {
  const email = str(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };

  // Passwords are checked inside PostgreSQL with pgcrypto (bcrypt).
  const staff = await queryOne<{ staff_id: number; full_name: string; role: Role }>(
    `SELECT staff_id, full_name, role FROM staff
     WHERE lower(email) = $1 AND is_active AND role <> 'Operations'
       AND password_hash = crypt($2, password_hash)`,
    [email, password],
  );
  if (staff) {
    await createSession({ kind: "staff", id: staff.staff_id, name: staff.full_name, role: staff.role });
    go(homeFor(staff.role));
  }

  const client = await queryOne<{ client_id: number; full_name: string }>(
    `SELECT client_id, full_name FROM client
     WHERE lower(email) = $1 AND password_hash = crypt($2, password_hash)`,
    [email, password],
  );
  if (client) {
    await createSession({ kind: "client", id: client.client_id, name: client.full_name, role: "Client" });
    go("/client");
  }

  return { error: "That email and password do not match an account." };
}

/** Screen 02B — client self-registration. */
export async function register(_: FormState, form: FormData): Promise<FormState> {
  const f = {
    name: str(form, "full_name"),
    phone: str(form, "phone"),
    cnic: str(form, "cnic"),
    email: str(form, "email").toLowerCase(),
    address: str(form, "address"),
    password: String(form.get("password") ?? ""),
    confirm: String(form.get("confirm") ?? ""),
  };
  if (!f.name || !f.phone || !f.cnic || !f.email || !f.address) return { error: "Please fill in every field." };
  if (!/^\d{5}-\d{7}-\d$/.test(f.cnic)) return { error: "CNIC must be in the format 12345-1234567-1." };
  if (f.password.length < 8) return { error: "Choose a password of at least 8 characters." };
  if (f.password !== f.confirm) return { error: "The two passwords do not match." };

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
  if (error || !id) return { error: error ?? "Could not create the account." };
  await createSession({ kind: "client", id, name: f.name, role: "Client" });
  return goWith("/client", "Welcome! Your account is ready.");
}

export async function signOut() {
  await destroySession();
  go("/login");
}
