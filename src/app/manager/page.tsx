import Link from "next/link";
import { ButtonLink, Card, Chip, Flash, Kpi, PageHeading, cx } from "@/components/ui";
import { query } from "@/lib/db";
import { bookingCode, date, shortDate, todayPk, wall } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { ReviewDialog } from "./review-dialog";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

type Ev = { event_id: number; event_name: string; event_type: string; status: string; start_at: string; client_name: string | null; guests: number | null; event_manager_id: number | null };

// Screen 11 · Event Manager dashboard (+ 13B review dialog via ?review=id)
export default async function ManagerDashboard({ searchParams }: PageProps<"/manager">) {
  const s = await requireRole("Event Manager");
  const sp = await searchParams;
  const today = todayPk();
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : today.slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const first = `${month}-01`;
  const nextMonth = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  const prevMonth = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;

  const [upcoming, requests, monthEvents, toRate] = await Promise.all([
    query<Ev>(`SELECT event_id, event_name, event_type, status, start_at, client_name, guests, event_manager_id FROM v_upcoming_events ORDER BY start_at`),
    query<Ev>(
      `SELECT event_id, event_name, event_type, status, start_at, client_name, guests, event_manager_id FROM v_event_overview
       WHERE status = 'Requested' AND (event_manager_id IS NULL OR event_manager_id = $1) ORDER BY event_manager_id NULLS FIRST, start_at`,
      [s.id],
    ),
    query<{ day: number; status: string }>(
      `SELECT EXTRACT(DAY FROM start_at)::int AS day, status FROM event
       WHERE start_at >= $1::date AND start_at < ($1::date + INTERVAL '1 month') AND status IN ('Requested','Confirmed','Completed')`,
      [first],
    ),
    query<Ev>(
      `SELECT event_id, event_name, event_type, status, start_at, client_name, guests, event_manager_id FROM v_event_overview
       WHERE event_manager_id = $1 AND status IN ('Confirmed','Completed') AND end_at < now() AND end_at > now() - INTERVAL '30 days'
       ORDER BY start_at DESC`,
      [s.id],
    ),
  ]);
  const newRequests = requests.filter((r) => r.event_manager_id === null);
  const waiting = requests.filter((r) => r.event_manager_id !== null);
  const reviewId = typeof sp.review === "string" ? Number(sp.review) : null;

  // Calendar grid, Monday first.
  const startDow = (wall(first).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = [...Array(startDow).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const busy = new Map<number, string>();
  monthEvents.forEach((e) => { if (!busy.has(e.day) || e.status === "Confirmed") busy.set(e.day, e.status); });
  const todayDay = today.startsWith(month) ? Number(today.slice(8)) : 0;
  const last = upcoming.at(-1);

  return (
    <>
      <PageHeading eyebrow="Event Manager" title="Dashboard" subtitle="Plan the next 30 days and review new booking requests." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="flex flex-col gap-4">
        <div className="flex gap-3">
          <Kpi label="Scheduled events" value={upcoming.length} sub={upcoming.length ? `${shortDate(today)} – ${shortDate(last!.start_at)}` : "Nothing confirmed in the next 30 days"} />
          <Kpi label="New requests" value={newRequests.length} sub={newRequests.length ? "Awaiting review" : "No new requests"} />
          <Kpi label="Next event" value={upcoming[0] ? shortDate(upcoming[0].start_at) : "—"} sub={upcoming[0]?.event_name ?? "No upcoming events"} />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Card
            title={`${MONTHS[m - 1]} ${y}`}
            right={
              <span className="flex items-center gap-1.5">
                <Link href={`/manager?month=${prevMonth}`} className="rounded-xl bg-[#eeddd6] px-2 py-1 text-xs font-semibold text-primary" aria-label="Previous month">‹</Link>
                <span className="rounded-xl bg-[#eeddd6] px-2 py-1 text-xs font-semibold text-primary">Month view</span>
                <Link href={`/manager?month=${nextMonth}`} className="rounded-xl bg-[#eeddd6] px-2 py-1 text-xs font-semibold text-primary" aria-label="Next month">›</Link>
              </span>
            }
          >
            <div className="grid grid-cols-7 gap-1.5 text-center text-xs">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <div key={d} className="rounded bg-soft py-1.5 font-semibold text-muted">{d}</div>
              ))}
              {cells.map((d, i) => (
                <div
                  key={i}
                  className={cx(
                    "rounded py-1.5",
                    d && busy.get(d) === "Confirmed" ? "bg-primary font-semibold text-on-primary"
                      : d && busy.has(d) ? "bg-[#f3e4cb] font-semibold text-[#674620]"
                      : d === todayDay ? "bg-[#eddcd6] font-semibold" : "bg-[#f8f0e9]",
                  )}
                >
                  {d ?? "—"}
                </div>
              ))}
            </div>
            <p className="text-xs text-muted">Mulberry: confirmed events · Amber: requested or completed · Blush: today</p>
          </Card>

          <Card title="Next 30 days" right={<ButtonLink href="/manager/events/new">Create event</ButtonLink>}>
            {upcoming.length === 0 && <p className="text-[13px] text-muted">No confirmed events in the next 30 days.</p>}
            <ul className="flex flex-col gap-2">
              {upcoming.map((e) => (
                <li key={e.event_id} className="flex items-center gap-3">
                  <Chip kind="mulberry">{shortDate(e.start_at)}</Chip>
                  <Link href={`/manager/events/${e.event_id}`} className="flex-1 text-[15px] font-semibold hover:underline">{e.event_name}</Link>
                  <Chip kind="mulberry">{e.event_type}</Chip>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <Card title="New requests">
          {newRequests.length === 0 && <p className="text-[13px] text-muted">No new booking requests.</p>}
          {newRequests.map((r) => (
            <div key={r.event_id} className="flex items-center justify-between gap-3 border-b border-line pb-2 last:border-0 last:pb-0">
              <div>
                <p className="text-[15px] font-semibold">{r.event_name} · {bookingCode(r.event_id)}</p>
                <p className="text-[13px] text-muted">{date(r.start_at)} · {r.event_type} · {r.client_name} · {r.guests} guests</p>
              </div>
              <div className="flex items-center gap-2">
                <Chip>Requested</Chip>
                <ButtonLink href={`/manager?review=${r.event_id}`} kind="secondary" scroll={false}>Review request</ButtonLink>
              </div>
            </div>
          ))}
          {waiting.length > 0 && (
            <>
              <h3 className="mt-2 text-[15px] font-semibold">Accepted by you · waiting for the client&apos;s Advance</h3>
              {waiting.map((r) => (
                <Link key={r.event_id} href={`/manager/events/${r.event_id}`} className="flex items-center justify-between rounded-md bg-tint px-3 py-2 text-[13px] hover:bg-[#f3e9e3]">
                  <span>{r.event_name} · {bookingCode(r.event_id)} · {date(r.start_at)} · {r.client_name}</span>
                  <Chip kind="amber">Advance pending</Chip>
                </Link>
              ))}
            </>
          )}
        </Card>

        {toRate.length > 0 && (
          <Card title="Recently finished · rate staff and vendors">
            {toRate.map((e) => (
              <Link key={e.event_id} href={`/manager/events/${e.event_id}#staff`} className="flex items-center justify-between rounded-md bg-tint px-3 py-2 text-[13px] hover:bg-[#f3e9e3]">
                <span>{e.event_name} · {bookingCode(e.event_id)} · {date(e.start_at)}</span>
                <Chip>{e.status}</Chip>
              </Link>
            ))}
          </Card>
        )}
      </div>
      {reviewId && <ReviewDialog eventId={reviewId} />}
    </>
  );
}
