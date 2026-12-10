import { Enter } from "@/components/enter";
import { Card, Chip, Kpi, Note, PageHeading, Sub, Table, Td, cx } from "@/components/ui";
import { query, queryOne } from "@/lib/db";
import { date, money, monthLabel } from "@/lib/format";
import { requireRole } from "@/lib/session";

const short = (n: number) => (n >= 1_000_000 ? `PKR ${(n / 1_000_000).toFixed(2)}M` : n >= 1000 ? `PKR ${Math.round(n / 1000)}K` : money(n));

// Screen 21 · Reports — Finance (and Admin)
export const metadata = { title: "Reports" };

export default async function Reports() {
  const s = await requireRole("Finance", "Admin");
  const [months, kpi, events, dishes, issues] = await Promise.all([
    query<{ month: string; net: number; current: boolean }>(
      `SELECT to_char(m, 'YYYY-MM-DD') AS month, COALESCE(r.net_revenue, 0)::float8 AS net, (m = date_trunc('month', CURRENT_DATE)) AS current
       FROM generate_series(date_trunc('month', CURRENT_DATE) - INTERVAL '5 months', date_trunc('month', CURRENT_DATE), INTERVAL '1 month') m
       LEFT JOIN v_monthly_revenue r ON r.month = m::date ORDER BY m`,
    ),
    queryOne<{ profit: string; n: number; losses: number; avg_rating: string | null; rated: number; client_events: number }>(
      `SELECT COALESCE(SUM(profit), 0) AS profit, COUNT(*)::int AS n, COUNT(*) FILTER (WHERE profit < 0)::int AS losses,
              ROUND(AVG(client_rating), 1) AS avg_rating, COUNT(client_rating)::int AS rated,
              COUNT(*) FILTER (WHERE event_type <> 'Public')::int AS client_events
       FROM v_completed_events`,
    ),
    query<{ event_id: number; event_name: string; event_type: string; menu: string | null; start_at: string; revenue: string; vendor_costs: string; expenses: string; profit: string; client_rating: number | null }>(
      `SELECT event_id, event_name, event_type, menu, start_at, revenue, vendor_costs, expenses, profit, client_rating
       FROM v_completed_events ORDER BY start_at DESC LIMIT 15`,
    ),
    query<{ popularity_rank: number; item_name: string; times_served: number; guests_served: number }>(
      `SELECT popularity_rank::int, item_name, times_served::int, guests_served::int FROM v_popular_dishes
       WHERE times_served > 0 ORDER BY popularity_rank, item_name LIMIT 5`,
    ),
    query<{ kind: string; tone: string; title: string; detail: string }>(
      `SELECT * FROM (
         SELECT 'Loss' AS kind, 'red' AS tone, event_name AS title,
                'Expenses and vendor costs of ' || to_char(vendor_costs + expenses, 'FM999,999,990') || ' were higher than revenue of ' || to_char(revenue, 'FM999,999,990') || '.' AS detail, 1 AS ord
           FROM v_completed_events WHERE profit < 0
         UNION ALL
         SELECT 'Kitchen loss', 'red', e.event_name, 'PKR ' || to_char(x.amount, 'FM999,999,990') || COALESCE(': ' || x.description, '') || '.', 2
           FROM expense x JOIN event e USING (event_id) WHERE x.category = 'Loss'
         UNION ALL
         SELECT 'Rated ' || client_rating || ' / 5', 'amber', event_name, 'Client feedback: “' || COALESCE(client_feedback, 'no comment') || '”', 3
           FROM v_completed_events WHERE client_rating <= 4
         UNION ALL
         SELECT 'Staff', 'neutral', 'Lowest staff rating: ' || es.rating || ' / 5', s.full_name || ' (' || es.duty || ') at ' || e.event_name || '.', 4
           FROM event_staff es JOIN staff s USING (staff_id) JOIN event e USING (event_id)
           WHERE es.rating = (SELECT MIN(rating) FROM event_staff) AND es.rating <= 3
       ) i ORDER BY ord LIMIT 6`,
    ),
  ]);

  const total6 = months.reduce((t, m) => t + m.net, 0);
  const max = Math.max(1, ...months.map((m) => m.net));
  const topServed = Math.max(1, ...dishes.map((d) => d.times_served));

  return (
    <>
      <PageHeading eyebrow={s.role} title="Reports" subtitle="Revenue, profit per event, popular dishes and areas to improve." />
      <Enter>
        <div className="grid gap-3 md:grid-cols-3">
          <Kpi label="Revenue · last 6 months" value={short(total6)} sub={`${monthLabel(months[0].month)} – ${monthLabel(months.at(-1)!.month)} · payments + tickets − refunds`} />
          <Kpi label="Profit · completed events" value={short(Number(kpi?.profit ?? 0))} sub={`${kpi?.n ?? 0} events · ${kpi?.losses ?? 0} made a loss`} />
          <Kpi label="Average client rating" value={kpi?.avg_rating ? `${kpi.avg_rating} / 5` : "—"} sub={`${kpi?.rated ?? 0} of ${kpi?.client_events ?? 0} client events rated`} />
        </div>

        <Card title="Monthly revenue" right={<Chip kind="mulberry">Approved payments + ticket sales</Chip>}>
          <div className="stagger num flex h-[230px] items-end gap-2 px-1 pt-2 sm:gap-6 sm:px-2" role="img" aria-label={`Monthly revenue: ${months.map((m) => `${monthLabel(m.month)} ${short(m.net)}`).join(", ")}`}>
            {months.map((m) => (
              <div key={m.month} className="flex flex-1 flex-col items-center gap-1.5">
                <span className="text-center text-[11px] font-semibold sm:text-xs"><span className="hidden sm:inline">PKR </span>{short(m.net).replace("PKR ", "")}</span>
                <div className={cx("grow-y w-full rounded-t-md", m.current ? "bg-accent" : "bg-primary")} style={{ height: `${Math.max(4, Math.round((170 * m.net) / max))}px` }} />
                <span className="text-center text-[11px] text-muted sm:text-xs">{monthLabel(m.month)}</span>
              </div>
            ))}
          </div>
          <Note>The current month is to date (peach bar). Revenue counts money actually received: approved payments minus approved refunds, plus ticket sales of events that were not cancelled.</Note>
        </Card>

        <Card title="Profit per completed event" right={<Chip kind="mulberry">{`${kpi?.n ?? 0} events`}</Chip>}>
          <Table head={["Event", "Date", "Revenue", "Vendor costs", "Expenses", "Profit", "Client rating"]} empty="No completed events yet.">
            {events.map((e) => (
              <tr key={e.event_id}>
                <Td><span className="font-semibold">{e.event_name}</span><Sub>{e.event_type}{e.menu ? ` · ${e.menu}` : ""}</Sub></Td>
                <Td>{date(e.start_at)}</Td>
                <Td>{money(e.revenue)}</Td>
                <Td>{money(e.vendor_costs)}</Td>
                <Td>{money(e.expenses)}</Td>
                <Td className={Number(e.profit) < 0 ? "font-semibold text-danger" : "font-semibold"}>{money(e.profit)}</Td>
                <Td>
                  {e.client_rating ? <Chip kind={e.client_rating >= 5 ? "green" : "amber"}>{`${e.client_rating} / 5`}</Chip>
                    : e.event_type === "Public" ? <Chip>Public event</Chip> : <Chip kind="amber">Feedback pending</Chip>}
                </Td>
              </tr>
            ))}
          </Table>
          <Note>Profit = approved payments − refunds + ticket sales − vendor costs − all expenses, including losses.</Note>
        </Card>

        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
          <Card title="Popular dishes" right={<Chip kind="mulberry">Times served</Chip>}>
            {dishes.map((d) => (
              <div key={d.item_name} className="flex items-center gap-3 py-1.5">
                <Chip kind={d.popularity_rank === 1 ? "mulberry" : "neutral"}>{`#${d.popularity_rank}`}</Chip>
                <div className="flex-1">
                  <p className="text-[13px] font-semibold">{d.item_name}</p>
                  <p className="text-xs text-muted">{d.times_served} events · {d.guests_served} guests</p>
                </div>
                <div className="h-2.5 w-24 overflow-hidden rounded bg-[#f8f0e9] sm:w-40"><div className="grow-x h-2.5 rounded bg-primary" style={{ width: `${(100 * d.times_served) / topServed}%` }} /></div>
              </div>
            ))}
          </Card>
          <Card title="Areas for improvement" right={<Chip kind="amber">From losses and feedback</Chip>}>
            {issues.length === 0 && <p className="text-[13px] text-muted">No losses or low ratings recorded.</p>}
            {issues.map((i, n) => (
              <div key={n} className="flex items-start gap-3 py-1.5">
                <span className="flex w-[84px] shrink-0"><Chip kind={i.tone as "red" | "amber" | "neutral"}>{i.kind}</Chip></span>
                <div><p className="text-[13px] font-semibold">{i.title}</p><p className="text-xs text-muted">{i.detail}</p></div>
              </div>
            ))}
          </Card>
        </div>
      </Enter>
    </>
  );
}
