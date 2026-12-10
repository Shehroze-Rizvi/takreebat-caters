"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { Card, Chip, buttonClass, cx } from "@/components/ui";

export type CalendarEvent = { event_id: number; event_name: string; status: string; day: number; time: string };

/** Month view. Choosing a marked date lists that day's events underneath. */
export function Calendar({ title, monthLabel, startOffset, daysInMonth, today, prevHref, nextHref, events }: {
  title: string; monthLabel: string; startOffset: number; daysInMonth: number; today: number; prevHref: string; nextHref: string; events: CalendarEvent[];
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const on = (d: number) => events.filter((e) => e.day === d);
  const cells: (number | null)[] = [...Array<null>(startOffset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const list = picked ? on(picked) : [];

  return (
    <Card
      title={title}
      right={
        <span className="flex items-center gap-1.5">
          <Link href={prevHref} scroll={false} aria-label="Previous month" className={buttonClass("ghost", "!px-2")}><ChevronLeft /></Link>
          <Link href={nextHref} scroll={false} aria-label="Next month" className={buttonClass("ghost", "!px-2")}><ChevronRight /></Link>
        </span>
      }
    >
      <div key={monthLabel} className="month num grid grid-cols-7 gap-1.5 text-center text-xs">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d} className="rounded bg-soft py-1.5 font-semibold text-muted">{d}</div>
        ))}
        {cells.map((d, i) => {
          if (d === null) return <div key={i} aria-hidden="true" className="rounded bg-[#f8f0e9]/50 py-1.5">&nbsp;</div>;
          const es = on(d);
          const isToday = d === today;
          const base = cx("rounded py-1.5", isToday && "ring-2 ring-inset ring-accent");
          if (es.length === 0) {
            return <div key={i} aria-current={isToday ? "date" : undefined} className={cx(base, isToday ? "bg-[#eddcd6] font-semibold" : "bg-[#f8f0e9]")}>{d}</div>;
          }
          const confirmed = es.some((e) => e.status === "Confirmed");
          return (
            <button
              key={i}
              type="button"
              aria-pressed={picked === d}
              aria-label={`${d} ${monthLabel}: ${es.map((e) => e.event_name).join(", ")}`}
              title={es.map((e) => e.event_name).join(", ")}
              onClick={() => setPicked(picked === d ? null : d)}
              className={cx(
                "btn font-semibold",
                base,
                confirmed ? "bg-primary text-on-primary hover:bg-[#5a2e38]" : "bg-[#f3e4cb] text-[#674620] hover:bg-[#ecd8b6]",
                picked === d && "outline-2 outline-offset-2 outline-primary",
              )}
            >
              {d}
            </button>
          );
        })}
      </div>
      <div aria-live="polite">
        {list.length > 0 && (
          <ul key={picked} className="pop flex flex-col gap-1.5 rounded-lg bg-tint p-2.5">
            {list.map((e) => (
              <li key={e.event_id} className="flex items-center justify-between gap-3 text-[13px]">
                <Link href={`/manager/events/${e.event_id}`} className="min-w-0 font-semibold hover:underline">
                  {e.event_name}<span className="num font-normal text-muted"> · {e.time}</span>
                </Link>
                <Chip>{e.status}</Chip>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="text-xs leading-4 text-muted">Mulberry: confirmed · Amber: requested or completed · Outlined: today. Choose a marked date to see its events.</p>
    </Card>
  );
}
