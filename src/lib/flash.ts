import "server-only";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

/**
 * Ends a server action on another page with fresh data. The browser keeps
 * copies of pages it has visited; after a change (or a different sign-in) they
 * are out of date, so they are dropped first. Use this, not redirect(), in
 * every server action.
 */
export function go(path: string): never {
  revalidatePath("/", "layout");
  redirect(path);
}

export type Flash = { id: number; tone: "ok" | "error"; text: string };
const FLASH = "tc_flash"; // also named in components/toaster.tsx, which clears it

async function leave(error: string | null, ok: string) {
  const flash: Flash = { id: Date.now(), tone: error ? "error" : "ok", text: error ?? ok };
  // base64url: Next.js forwards the cookie undecoded on a redirect, where "%" or ";" would break it.
  const value = Buffer.from(JSON.stringify(flash)).toString("base64url");
  (await cookies()).set(FLASH, value, { path: "/", sameSite: "lax", maxAge: 20 });
}

/** Ends a server action on another page, with a confirmation shown there. */
export async function goWith(path: string, ok: string): Promise<never> {
  await leave(null, ok);
  return go(path);
}

/**
 * Ends a server action with a message for <Toaster>. The message travels in a
 * short-lived cookie. If the person is already on `path`, the data refreshes
 * in place: scroll position, open panels and filters stay as they were.
 * Always `return back(…)`.
 */
export async function back(path: string, error: string | null, ok = "Saved."): Promise<void> {
  await leave(error, ok);
  const target = new URL(path, "http://local");
  const from = (await headers()).get("referer");
  const here = from ? new URL(from) : null;
  // A dialog is part of the address, so opening or closing one is a move to another page.
  const dialog = (u: URL) => ["review", "cancel"].map((k) => u.searchParams.get(k)).join();
  const same = here?.pathname === target.pathname && dialog(here) === dialog(target);
  if (same) revalidatePath("/", "layout");
  else go(path);
}

/** The message left by the action that has just finished, if any. */
export async function readFlash(): Promise<Flash | null> {
  const raw = (await cookies()).get(FLASH)?.value;
  if (!raw) return null;
  try {
    const f = JSON.parse(Buffer.from(raw, "base64url").toString()) as Flash;
    return typeof f.id === "number" && typeof f.text === "string" ? { id: f.id, tone: f.tone === "error" ? "error" : "ok", text: f.text } : null;
  } catch {
    return null;
  }
}

/** Reads a form field as a trimmed string ("" when missing). */
export function str(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}

/** Reads a form field as a number, or null when empty / not a number. */
export function num(form: FormData, key: string): number | null {
  const v = str(form, key);
  if (v === "") return null;
  const n = Number(v.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}
