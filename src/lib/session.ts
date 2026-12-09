import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export type Role = "Client" | "Admin" | "Event Manager" | "Catering Manager" | "Finance";

export type Session = {
  kind: "client" | "staff";
  id: number; // client_id or staff_id
  name: string;
  role: Role;
};

const COOKIE = "tc_session";
const MAX_AGE = 60 * 60 * 12; // 12 hours

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET is missing or too short (see .env.example)");
  return s;
}

function sign(data: string): string {
  return createHmac("sha256", secret()).update(data).digest("base64url");
}

/** Where each role lands after signing in. */
export function homeFor(role: Role): string {
  switch (role) {
    case "Client":
      return "/client";
    case "Event Manager":
      return "/manager";
    case "Catering Manager":
      return "/catering";
    case "Finance":
      return "/finance";
    case "Admin":
      return "/finance/reports";
  }
}

export async function createSession(s: Session): Promise<void> {
  const data = Buffer.from(JSON.stringify({ ...s, exp: Date.now() + MAX_AGE * 1000 })).toString("base64url");
  (await cookies()).set(COOKIE, `${data}.${sign(data)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function getSession(): Promise<Session | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [data, mac] = raw.split(".");
  if (!data || !mac) return null;
  const expected = Buffer.from(sign(data));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const s = JSON.parse(Buffer.from(data, "base64url").toString()) as Session & { exp: number };
    if (s.exp < Date.now()) return null;
    return { kind: s.kind, id: s.id, name: s.name, role: s.role };
  } catch {
    return null;
  }
}

export async function destroySession(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

/** Use at the top of every page and every server action: only these roles may continue. */
export async function requireRole(...roles: Role[]): Promise<Session> {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!roles.includes(s.role)) redirect(homeFor(s.role));
  return s;
}
