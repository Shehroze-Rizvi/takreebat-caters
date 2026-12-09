// Formatting helpers. Database timestamps arrive as Pakistan-time strings
// ("2026-12-19 19:00:00"); they are parsed as plain wall-clock values (in UTC
// fields) so the server's own time zone never shifts them.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Parse "YYYY-MM-DD[ HH:MM[:SS]]" into a Date whose UTC fields hold the wall-clock time. */
export function wall(ts: string): Date {
  const [d, t = "00:00:00"] = ts.trim().split(/[ T]/);
  const [y, m, day] = d.split("-").map(Number);
  const [hh, mm] = t.split(":").map(Number);
  return new Date(Date.UTC(y, m - 1, day, hh || 0, mm || 0));
}

/** Current wall-clock time in Pakistan (UTC+5, no daylight saving). */
export function nowPk(): Date {
  return new Date(Date.now() + 5 * 3600 * 1000);
}

export function todayPk(): string {
  return nowPk().toISOString().slice(0, 10);
}

export const bookingCode = (id: number | string) => `TK-${String(id).padStart(3, "0")}`;

export function money(v: string | number | null | undefined): string {
  const n = Number(v ?? 0);
  const whole = Math.abs(n % 1) < 0.005;
  const s = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
  return `${n < 0 ? "− " : ""}PKR ${s}`;
}

/** 19 Dec 2026 */
export function date(ts: string | null | undefined): string {
  if (!ts) return "—";
  const d = wall(ts);
  return `${String(d.getUTCDate()).padStart(2, "0")} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** 19 Dec */
export function shortDate(ts: string): string {
  const d = wall(ts);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** Saturday, 19 December 2026 */
export function longDate(ts: string): string {
  const d = wall(ts);
  return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS_LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** 7:00 PM */
export function time(ts: string): string {
  const d = wall(ts);
  const h = d.getUTCHours();
  return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** 14 Dec, 7:00 PM */
export function dateTime(ts: string): string {
  return `${shortDate(ts)}, ${time(ts)}`;
}

export function monthLabel(ts: string): string {
  const d = wall(ts);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "5 days left", "18 hours left", "Passed" */
export function countdown(ts: string): { label: string; passed: boolean } {
  const ms = wall(ts).getTime() - nowPk().getTime();
  if (ms <= 0) return { label: "Passed", passed: true };
  const hours = Math.floor(ms / 3600000);
  if (hours < 48) return { label: `${hours} hour${hours === 1 ? "" : "s"} left`, passed: false };
  const days = Math.floor(hours / 24);
  return { label: `${days} days left`, passed: false };
}

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}
