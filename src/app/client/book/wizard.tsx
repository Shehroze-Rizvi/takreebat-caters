"use client";

import { useState } from "react";
import { SubmitButton } from "@/components/form-bits";
import { Button, Card, Field, Input, Note, Select, cx } from "@/components/ui";
import { createBooking } from "./actions";

export type Venue = { venue_id: number; venue_name: string; city: string; capacity: number; rental_fee: number };
export type Pkg = { package_id: number; package_name: string; starter_count: number; main_count: number; dessert_count: number; live_counter_count: number; price_per_item: number };
export type MenuItem = { item_id: number; item_name: string; category: "Starter" | "Main" | "Dessert" | "Live Counter"; price_per_head: number | null; flat_fee: number | null };

type Kind = "Private" | "Catering Only";
type MenuChoice = number | "custom" | "none"; // package id, custom menu, or no catering

const CATEGORIES = [
  { key: "Starter", label: "Starters", count: (p: Pkg) => p.starter_count },
  { key: "Main", label: "Mains", count: (p: Pkg) => p.main_count },
  { key: "Dessert", label: "Desserts", count: (p: Pkg) => p.dessert_count },
] as const;

const pkr = (n: number) => `PKR ${Math.round(n).toLocaleString("en-US")}`;

function Steps({ step }: { step: number }) {
  return (
    <ol className="mb-4 grid grid-cols-3 gap-3">
      {["Event details", "Menu & counters", "Review & submit"].map((l, i) => (
        <li key={l} className={cx("rounded-lg px-3 py-2 text-[13px] font-semibold", step === i + 1 ? "bg-primary text-on-primary" : "bg-soft text-ink")}>
          {String(i + 1).padStart(2, "0")}&nbsp;&nbsp;{l}
        </li>
      ))}
    </ol>
  );
}

function Toggle({ on, onClick, children, disabled }: { on: boolean; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={on}
      className={cx(
        "flex-1 rounded-lg px-3 py-2 text-left text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-40",
        on ? "bg-primary text-on-primary" : "bg-soft text-ink hover:bg-[#e8dcd3]",
      )}
    >
      {children}
    </button>
  );
}

export function BookingWizard(props: { venues: Venue[]; packages: Pkg[]; items: MenuItem[]; discountPct: number; standaloneCharge: number; today: string; nowMs: number }) {
  const { venues, packages, items, discountPct, standaloneCharge, today, nowMs } = props;
  const [step, setStep] = useState(1);
  const [kind, setKind] = useState<Kind>("Private");
  const [name, setName] = useState("");
  const [day, setDay] = useState("");
  const [start, setStart] = useState("19:00");
  const [end, setEnd] = useState("23:00");
  const [guests, setGuests] = useState(100);
  const [venueId, setVenueId] = useState<number | "">(venues[0]?.venue_id ?? "");
  const [address, setAddress] = useState("");
  const [menu, setMenu] = useState<MenuChoice>(packages[0]?.package_id ?? "custom");
  const [chosen, setChosen] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);

  const pkg = typeof menu === "number" ? packages.find((p) => p.package_id === menu) ?? null : null;
  const venue = venues.find((v) => v.venue_id === venueId) ?? null;
  const catering = menu !== "none";
  const byId = new Map(items.map((i) => [i.item_id, i]));
  const chosenItems = chosen.map((id) => byId.get(id)!).filter(Boolean);
  const counters = chosenItems.filter((i) => i.category === "Live Counter");
  const dishes = chosenItems.filter((i) => i.category !== "Live Counter");
  const countOf = (cat: string) => chosenItems.filter((i) => i.category === cat).length;

  // Hours until the event: inside 72 h the whole menu must be chosen now.
  const hoursAway = day ? (Date.parse(`${day}T${start}:00+05:00`) - nowMs) / 3600000 : Infinity;
  const late = hoursAway < 72;

  // Same formula as the database view v_event_bill (doc 8.1).
  const bill = (() => {
    const fee = kind === "Private" ? venue?.rental_fee ?? 0 : standaloneCharge;
    if (!catering) {
      const base = fee;
      const discount = Math.round(base * discountPct) / 100;
      return { fee, bufferPct: 0, billed: 0, rate: 0, food: 0, counters: 0, base, discount, total: base - discount };
    }
    const bufferPct = guests >= 100 ? 10 : 5;
    const billed = Math.ceil((guests * (100 + bufferPct)) / 100);
    const rate = pkg ? pkg.price_per_item * dishes.length : dishes.reduce((s, i) => s + (i.price_per_head ?? 0), 0);
    const food = billed * rate;
    const ctr = counters.reduce((s, i) => s + (i.flat_fee ?? 0), 0);
    const base = fee + food + ctr;
    const discount = Math.round(base * discountPct) / 100;
    return { fee, bufferPct, billed, rate, food, counters: ctr, base, discount, total: base - discount };
  })();

  function toggleItem(item: MenuItem) {
    setError(null);
    if (chosen.includes(item.item_id)) return setChosen(chosen.filter((x) => x !== item.item_id));
    if (pkg) {
      const limit = item.category === "Live Counter" ? pkg.live_counter_count : CATEGORIES.find((c) => c.key === item.category)!.count(pkg);
      if (countOf(item.category) >= limit) {
        return setError(limit === 0 ? `The ${pkg.package_name} package has no ${item.category.toLowerCase()}s.` : `The ${pkg.package_name} package includes ${limit} ${item.category.toLowerCase()}${limit === 1 ? "" : "s"}. Remove one first.`);
      }
    }
    setChosen([...chosen, item.item_id]);
  }

  function next() {
    setError(null);
    if (step === 1) {
      if (!name.trim()) return setError("Give your event a name, e.g. “Mehndi at Gulberg Hall”.");
      if (!day || day < today) return setError("Choose an event date from today onwards.");
      if (!guests || guests < 1) return setError("Enter the number of guests.");
      if (kind === "Private" && !venue) return setError("Choose a venue.");
      if (kind === "Private" && venue && guests > venue.capacity) return setError(`${venue.venue_name} holds up to ${venue.capacity} guests.`);
      if (kind === "Catering Only" && !address.trim()) return setError("Enter the address where the food should be served.");
      if (kind === "Catering Only" && !catering) return setError("Catering Only needs a menu: choose a package or a custom menu.");
      return setStep(catering ? 2 : 3);
    }
    if (step === 2) {
      if (dishes.length === 0) return setError("Choose at least one dish.");
      if (late && pkg) {
        const missing = CATEGORIES.filter((c) => countOf(c.key) !== c.count(pkg));
        if (missing.length) return setError(`Your event is less than 72 hours away, so the full menu is needed now: choose ${missing.map((c) => `${c.count(pkg)} ${c.label.toLowerCase()}`).join(", ")}.`);
      }
      return setStep(3);
    }
  }

  const grouped = (cat: MenuItem["category"]) => items.filter((i) => i.category === cat);

  return (
    <div className="flex flex-col gap-4">
      <Steps step={step} />
      {error && <Note tone="error">{error}</Note>}

      {step === 1 && (
        <>
          <Card title="Event details">
            <div className="flex gap-3">
              <Toggle on={kind === "Private"} onClick={() => setKind("Private")}>{kind === "Private" ? "◉" : "○"}&nbsp;&nbsp;Private event</Toggle>
              <Toggle on={kind === "Catering Only"} onClick={() => { setKind("Catering Only"); if (menu === "none") setMenu(packages[0]?.package_id ?? "custom"); }}>
                {kind === "Catering Only" ? "◉" : "○"}&nbsp;&nbsp;Catering Only
              </Toggle>
            </div>
            <Field label="Event name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mehndi at Gulberg Hall" maxLength={150} /></Field>
            <div className="flex gap-3">
              <Field label="Event date"><Input type="date" min={today} value={day} onChange={(e) => setDay(e.target.value)} /></Field>
              <Field label="Start time"><Input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
              <Field label="End time" hint={end <= start ? "Ends after midnight" : undefined}><Input type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
              <Field label="Guest count"><Input type="number" min={1} value={guests || ""} onChange={(e) => setGuests(Number(e.target.value))} /></Field>
            </div>
            <div className="flex gap-3">
              <Field label="Private · Venue">
                <Select disabled={kind !== "Private"} value={venueId} onChange={(e) => setVenueId(Number(e.target.value))}>
                  {venues.map((v) => <option key={v.venue_id} value={v.venue_id}>{v.venue_name}, {v.city} · up to {v.capacity} guests</option>)}
                </Select>
              </Field>
              <Field label="Catering Only · Service address">
                <Input disabled={kind !== "Catering Only"} value={address} onChange={(e) => setAddress(e.target.value)} placeholder={kind === "Catering Only" ? "Street address, area, city" : "Shown for Catering Only; no venue"} />
              </Field>
            </div>
            <Note>A venue cannot be double booked on the same date. Private events may be booked without catering.</Note>
          </Card>
          <Card title="Package or custom menu">
            <div className="flex gap-3">
              {packages.map((p) => (
                <Toggle key={p.package_id} on={menu === p.package_id} onClick={() => { setMenu(p.package_id); setChosen([]); }}>{p.package_name}</Toggle>
              ))}
              <Toggle on={menu === "custom"} onClick={() => { setMenu("custom"); setChosen([]); }}>Custom menu</Toggle>
              <Toggle on={menu === "none"} disabled={kind === "Catering Only"} onClick={() => { setMenu("none"); setChosen([]); }}>No catering</Toggle>
            </div>
            <p className="text-[13px] text-muted">
              {pkg
                ? `${pkg.package_name} selected · ${pkr(pkg.price_per_item)} per dish per guest · ${pkg.starter_count} starters, ${pkg.main_count} mains, ${pkg.dessert_count} dessert${pkg.dessert_count === 1 ? "" : "s"}, up to ${pkg.live_counter_count} live counter${pkg.live_counter_count === 1 ? "" : "s"}.`
                : menu === "custom"
                  ? "Custom menu · each dish has its own per-guest price. Live counters are a flat fee."
                  : "No catering · venue booking only."}
            </p>
          </Card>
          <Card>
            <div className="flex items-center justify-between">
              <p className="text-[15px] font-semibold">Current estimate · {pkr(bill.total)} · itemized in step 03</p>
              <Button onClick={next}>{catering ? "Continue to menu" : "Review price"}</Button>
            </div>
          </Card>
        </>
      )}

      {step === 2 && (
        <>
          <Card title={pkg ? `${pkg.package_name} package` : "Custom menu"} right={late ? <span className="text-xs font-semibold text-danger">Less than 72 hours away: complete the menu now</span> : undefined}>
            {CATEGORIES.map((c) => (
              <div key={c.key} className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-[15px] font-semibold">{c.label}</h3>
                  <span className="rounded-xl bg-[#eeddd6] px-2 py-1 text-xs font-semibold text-primary">
                    {pkg ? `${countOf(c.key)} of ${c.count(pkg)} ${c.label.toLowerCase()} selected` : `${countOf(c.key)} selected`}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {grouped(c.key).map((i) => {
                    const on = chosen.includes(i.item_id);
                    return (
                      <button key={i.item_id} type="button" aria-pressed={on} onClick={() => toggleItem(i)}
                        className={cx("rounded-lg px-3 py-2 text-left text-[13px] font-semibold", on ? "bg-primary text-on-primary" : "bg-soft hover:bg-[#e8dcd3]")}>
                        {on ? "✓" : "○"}&nbsp;&nbsp;{i.item_name}
                        {!pkg && <span className={cx("ml-1 font-normal", on ? "text-nav-ink" : "text-muted")}>· {pkr(i.price_per_head ?? 0)}/guest</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </Card>
          <Card title="Live Counters" right={pkg ? <span className="rounded-xl bg-[#eeddd6] px-2 py-1 text-xs font-semibold text-primary">{counters.length} of {pkg.live_counter_count} allowed</span> : undefined}>
            <div className="grid grid-cols-2 gap-3">
              {grouped("Live Counter").map((i) => {
                const on = chosen.includes(i.item_id);
                return (
                  <button key={i.item_id} type="button" aria-pressed={on} onClick={() => toggleItem(i)}
                    className={cx("rounded-lg px-3 py-2 text-left text-[13px] font-semibold", on ? "bg-primary text-on-primary" : "bg-soft hover:bg-[#e8dcd3]")}>
                    {on ? "✓" : "○"}&nbsp;&nbsp;{i.item_name} · {pkr(i.flat_fee ?? 0)} flat
                  </button>
                );
              })}
            </div>
            <Note>Each live counter is a flat fee, not a per-guest charge.</Note>
          </Card>
          <div className="flex justify-between">
            <Button kind="secondary" onClick={() => setStep(1)}>Back to event details</Button>
            <Button onClick={next}>Review price</Button>
          </div>
        </>
      )}

      {step === 3 && (
        <form action={createBooking} className="flex flex-col gap-4">
          {Object.entries({
            event_type: kind, event_name: name.trim(), day, start, end, guests: String(guests),
            venue_id: kind === "Private" ? String(venueId) : "", address: kind === "Catering Only" ? address.trim() : "",
            menu: String(menu), items: chosen.join(","),
          }).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <Card title="Estimated total" right={<span className="rounded-xl bg-[#eeddd6] px-2 py-1 text-xs font-semibold text-primary">PKR · estimate</span>}>
            <dl className="flex flex-col text-[15px]">
              <Row label={kind === "Private" ? `Booking fee · ${venue?.venue_name ?? ""}` : "Standalone service charge (quoted, may be adjusted)"} value={pkr(bill.fee)} />
              {catering && (
                <Row
                  label={`Food · (${guests} guests + ${bill.bufferPct}% buffer = ${bill.billed}) × ${pkr(bill.rate)} per guest${pkg ? ` (${dishes.length} dishes × ${pkr(pkg.price_per_item)})` : ""}`}
                  value={pkr(bill.food)}
                />
              )}
              {counters.map((c) => <Row key={c.item_id} label={`Live counter · ${c.item_name}`} value={pkr(c.flat_fee ?? 0)} />)}
              {discountPct > 0 && <Row label={`Repeat-client discount · ${discountPct}% of fee, food and counters`} value={`− ${pkr(bill.discount)}`} />}
              <div className="mt-1 flex justify-between rounded bg-[#eddcd6] px-2.5 py-3 text-lg font-semibold">
                <dt>Estimated total</dt><dd>{pkr(bill.total)}</dd>
              </div>
            </dl>
          </Card>
          <Card title="How this estimate is calculated">
            <Note>Food buffer: 10% for 100 guests or more, 5% below 100. {catering ? `${guests} guests become ${bill.billed} billable portions.` : ""}</Note>
            <Note>Repeat-client discount: 3% from your 3rd booking, 10% from your 5th{discountPct ? ` — you get ${discountPct}%` : ""}.</Note>
            <Note>Payments: 30% advance once an event manager accepts the request, up to 80% when the guest count is confirmed (5 days before), and the rest on the event day.</Note>
          </Card>
          <div className="flex justify-between">
            <Button type="button" kind="secondary" onClick={() => setStep(catering ? 2 : 1)}>{catering ? "Back to menu" : "Back to event details"}</Button>
            <SubmitButton pendingText="Sending request…">Submit booking request</SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between rounded px-2.5 py-2 odd:bg-[#f9f1ed]">
      <dt>{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}
