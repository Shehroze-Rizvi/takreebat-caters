import "server-only";
import { redirect } from "next/navigation";

/**
 * Ends a server action by going back to `path` with a message the page shows
 * in its <Flash> banner (?error=… or ?ok=…). Any existing query is kept.
 */
export function back(path: string, error: string | null, ok?: string): never {
  const url = new URL(path, "http://local");
  url.searchParams.delete("error");
  url.searchParams.delete("ok");
  if (error) url.searchParams.set("error", error);
  else if (ok) url.searchParams.set("ok", ok);
  redirect(url.pathname + url.search + url.hash);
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
