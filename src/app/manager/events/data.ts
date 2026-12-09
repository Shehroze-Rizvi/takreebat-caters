import "server-only";
import { query } from "@/lib/db";
import { money } from "@/lib/format";
import type { DishOpt, Option, PkgOpt, VenueOpt } from "./event-form";

/** Lists the create / edit event form needs. */
export async function formOptions() {
  const [clients, venues, packages, dishes] = await Promise.all([
    query<{ id: number; label: string }>(`SELECT client_id AS id, full_name || ' · ' || phone AS label FROM client ORDER BY full_name`),
    query<VenueOpt>(`SELECT venue_id, venue_name, city, capacity, rental_fee::float8 AS rental_fee FROM venue WHERE is_active ORDER BY venue_name`),
    query<{ package_id: number; package_name: string; starter_count: number; main_count: number; dessert_count: number; live_counter_count: number; price_per_item: string }>(
      `SELECT * FROM package WHERE is_active ORDER BY price_per_item`,
    ),
    query<{ item_id: number; item_name: string; category: string; price_per_head: string | null; flat_fee: string | null }>(
      `SELECT item_id, item_name, category, price_per_head, flat_fee FROM menu_item WHERE is_active ORDER BY category, item_name`,
    ),
  ]);
  return {
    clients: clients as Option[],
    venues,
    packages: packages.map<PkgOpt>((p) => ({
      package_id: p.package_id,
      package_name: p.package_name,
      summary: `${p.starter_count}+${p.main_count}+${p.dessert_count} dishes, ${p.live_counter_count} counter(s), ${money(p.price_per_item)}/dish/guest`,
    })),
    dishes: dishes.map<DishOpt>((d) => ({
      item_id: d.item_id,
      item_name: d.item_name,
      category: d.category,
      price: d.flat_fee ? `${money(d.flat_fee)} flat` : `${money(d.price_per_head)}/guest`,
    })),
  };
}

/** "2026-12-19" + "23:00" → "2026-12-20 01:00" when the end time is past midnight. */
export function endTimestamp(day: string, start: string, end: string): string {
  if (end > start) return `${day} ${end}`;
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return `${d.toISOString().slice(0, 10)} ${end}`;
}
