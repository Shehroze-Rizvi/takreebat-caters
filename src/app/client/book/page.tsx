import { PageHeading, Flash } from "@/components/ui";
import { query, queryOne } from "@/lib/db";
import { STANDALONE_SERVICE_CHARGE } from "@/lib/config";
import { todayPk } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { BookingWizard, type MenuItem, type Pkg, type Venue } from "./wizard";

// Screens 05 · New booking, 06 · Menu selection, 07 · Price breakdown
export default async function NewBookingPage({ searchParams }: PageProps<"/client/book">) {
  const s = await requireRole("Client");
  const sp = await searchParams;
  const [venues, packages, items, disc, clock] = await Promise.all([
    query<Venue>(`SELECT venue_id, venue_name, city, capacity, rental_fee::float8 AS rental_fee FROM venue WHERE is_active ORDER BY venue_name`),
    query<Pkg>(
      `SELECT package_id, package_name, starter_count, main_count, dessert_count, live_counter_count, price_per_item::float8 AS price_per_item
       FROM package WHERE is_active ORDER BY price_per_item`,
    ),
    query<MenuItem>(
      `SELECT item_id, item_name, category, price_per_head::float8 AS price_per_head, flat_fee::float8 AS flat_fee
       FROM menu_item WHERE is_active ORDER BY category, item_name`,
    ),
    queryOne<{ pct: number }>(`SELECT fn_repeat_discount($1)::float8 AS pct`, [s.id]),
    // Database clock (epoch ms) for the 72-hour late-booking check.
    queryOne<{ ms: number }>(`SELECT (extract(epoch FROM now()) * 1000)::float8 AS ms`),
  ]);

  return (
    <>
      <PageHeading eyebrow="Client" title="New booking" subtitle="Tell us when and where you’re hosting." />
      <Flash error={sp.error} />
      <BookingWizard
        venues={venues}
        packages={packages}
        items={items}
        discountPct={disc?.pct ?? 0}
        standaloneCharge={STANDALONE_SERVICE_CHARGE}
        today={todayPk()}
        nowMs={clock?.ms ?? 0}
      />
    </>
  );
}
