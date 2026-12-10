import Link from "next/link";
import { Enter } from "@/components/enter";
import { ButtonLink, Card, Chip, Kpi, PageHeading } from "@/components/ui";
import { query } from "@/lib/db";
import { bookingCode, date, shortDate, time, todayPk, wall } from "@/lib/format";
import { readFlash } from "@/lib/flash";
import { requireRole } from "@/lib/session";
import { Calendar } from "./calendar";
import { ReviewDialog } from "./review-dialog";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

type Ev = { event_id: number; event_name: string; event_type: string; status: string; start_at: string; client_name: string | null; guests: number | null; event_manager_id: number | null };

// Screen 11 · Event Manager dashboard (+ 13B review dialog via ?review=id)
export const metadata = { title: "Dashboard" };

export default async function ManagerDashboard({ searchParams }: PageProps<"/manager">) {
  const s = await requireRole("Event Manager");
  const sp = await searchParams;
  const flash = await readFlash();
  const today = todayPk();
  const month = typeof sp.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month) ? sp.month : today.slice(0, 7);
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
    query<{ event_id: number; event_name: string; start_at: string; day: number; status: string }>(
      `SELECT event_id, event_name, start_at, EXTRACT(DAY FROM start_at)::int AS day, status FROM event
       WHERE start_at >= $1::date AND start_at < ($1::date + INTERVAL '1 month') AND status IN ('Requested','Confirmed','Completed')
       ORDER BY start_at`,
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
  const reviewId = typeof sp.review === "string" && /^\d{1,9}$/.test(sp.review) ? Number(sp.review) : null;

  const last = upcoming.at(-1);

  return (
    <>
      <PageHeading eyebrow="Event Manager" title="Dashboard" subtitle="Plan the next 30 days and review new booking requests." />
      <Enter>
        <div className="grid gap-3 md:grid-cols-3">
          <Kpi label="Scheduled events" value={upcoming.length} sub={upcoming.length ? `${shortDate(today)} – ${shortDate(last!.start_at)}` : "Nothing confirmed in the next 30 days"} />
          <Kpi label="New requests" value={newRequests.length} sub={newRequests.length ? "Awaiting review" : "No new requests"} />
          <Kpi label="Next event" value={upcoming[0] ? shortDate(upcoming[0].start_at) : "—"} sub={upcoming[0]?.event_name ?? "No upcoming events"} />
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Calendar
            key={month}
            title={`${MONTHS[m - 1]} ${y}`}
            monthLabel={MONTHS[m - 1]}
            startOffset={(wall(first).getUTCDay() + 6) % 7}
            daysInMonth={new Date(Date.UTC(y, m, 0)).getUTCDate()}
            today={today.startsWith(month) ? Number(today.slice(8)) : 0}
            prevHref={`/manager?month=${prevMonth}`}
            nextHref={`/manager?month=${nextMonth}`}
            events={monthEvents.map((e) => ({ event_id: e.event_id, event_name: e.event_name, status: e.status, day: e.day, time: time(e.start_at) }))}
          />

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
            <div key={r.event_id} className="flex flex-col justify-between gap-3 border-b border-line pb-3 last:border-0 last:pb-0 sm:flex-row sm:items-center">
              <div>
                <p className="text-[15px] font-semibold">{r.event_name} · {bookingCode(r.event_id)}</p>
                <p className="text-[13px] text-muted">{date(r.start_at)} · {r.event_type} · {r.client_name} · {r.guests} guests</p>
              </div>
              <div className="flex items-center gap-2">
                <Chip>Requested</Chip>
                <ButtonLink href={`/manager?${typeof sp.month === "string" ? `month=${month}&` : ""}review=${r.event_id}`} kind="secondary" scroll={false}>Review request</ButtonLink>
              </div>
            </div>
          ))}
          {waiting.length > 0 && (
            <>
              <h3 className="mt-2 text-[15px] font-semibold">Accepted by you · waiting for the client&apos;s Advance</h3>
              {waiting.map((r) => (
                <Link key={r.event_id} href={`/manager/events/${r.event_id}`} className="flex items-center justify-between gap-3 rounded-md bg-tint px-3 py-2 text-[13px] transition-colors duration-150 hover:bg-[#f3e9e3]">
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
              <Link key={e.event_id} href={`/manager/events/${e.event_id}#staff`} className="flex items-center justify-between gap-3 rounded-md bg-tint px-3 py-2 text-[13px] transition-colors duration-150 hover:bg-[#f3e9e3]">
                <span>{e.event_name} · {bookingCode(e.event_id)} · {date(e.start_at)}</span>
                <Chip>{e.status}</Chip>
              </Link>
            ))}
          </Card>
        )}
      </Enter>
      {reviewId && <ReviewDialog key={reviewId} eventId={reviewId} closeHref={typeof sp.month === "string" ? `/manager?month=${month}` : "/manager"} error={flash?.tone === "error" ? flash.text : null} />}
    </>
  );
}
