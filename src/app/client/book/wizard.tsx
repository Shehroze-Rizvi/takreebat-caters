"use client";

import { useEffect, useRef, useState } from "react";
import { CountUp } from "@/components/count-up";
import { ActionForm, SubmitButton } from "@/components/form-bits";
import { AlertIcon, CheckIcon, Mark } from "@/components/icons";
import { Button, Card, Field, Input, Note, Select, cx, fieldRow } from "@/components/ui";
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

const STEPS = ["Event details", "Menu & counters", "Review & submit"];

/** Progress through the booking. Finished steps can be reopened. */
function Steps({ step, skipMenu, onOpen }: { step: number; skipMenu: boolean; onOpen: (n: number) => void }) {
  return (
    <ol className="grid grid-cols-3 gap-2 sm:gap-3">
      {STEPS.map((l, i) => {
        const n = i + 1;
        const done = n < step && !(n === 2 && skipMenu);
        const cls = cx(
          "btn flex h-full w-full flex-col gap-x-2 rounded-lg px-3 py-2 text-left text-[13px] font-semibold sm:flex-row sm:items-center",
          n === step ? "bg-primary text-on-primary" : done ? "bg-[#eeddd6] text-primary hover:bg-[#e6d0c7]" : "bg-soft text-muted",
        );
        const label = <><span className="num inline-flex items-center">{done ? <CheckIcon /> : String(n).padStart(2, "0")}</span>{n === 2 && skipMenu ? "No menu needed" : l}</>;
        return (
          <li key={l} aria-current={n === step ? "step" : undefined}>
            {done ? <button type="button" onClick={() => onOpen(n)} className={cls}>{label}</button> : <div className={cls}>{label}</div>}
          </li>
        );
      })}
    </ol>
  );
}

/** A choice button: round mark for "one of these", tick for "any of these". */
function Choice({ on, onClick, children, disabled, shape = "dot" }: { on: boolean; onClick: () => void; children: React.ReactNode; disabled?: boolean; shape?: "dot" | "tick" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={on}
      className={cx(
        "btn flex min-w-0 flex-1 items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] font-semibold leading-[17px]",
        on ? "bg-primary text-on-primary hover:bg-[#5a2e38]" : "bg-soft text-ink hover:bg-[#e8dcd3]",
      )}
    >
      <Mark on={on} shape={shape} />
      <span className="min-w-0">{children}</span>
    </button>
  );
}

/** Pinned to the bottom of the window: running total, what is missing, and the way on. */
function ActionBar({ total, error, back, children }: { total: string; error: string | null; back?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="sticky bottom-3 z-10 rounded-xl border border-line bg-surface px-[18px] py-3.5 shadow-[0_8px_28px_rgb(38_20_31/0.14)]">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        {back}
        <div className="min-w-0 flex-1 basis-52">
          <div role="alert">
            {error && <p className="pop flex items-start gap-2 text-[13px] font-semibold leading-[18px] text-danger"><span className="mt-px"><AlertIcon /></span>{error}</p>}
          </div>
          {!error && <p className="text-[13px] text-muted">Current estimate <span className="num ml-1 text-[17px] font-semibold text-ink"><CountUp text={total} /></span></p>}
        </div>
        {children}
      </div>
    </div>
  );
}

function Count({ children, full }: { children: React.ReactNode; full?: boolean }) {
  return <span className={cx("num rounded-xl px-2 py-1 text-xs font-semibold leading-4 transition-colors duration-200", full ? "bg-[#dce8db] text-[#345141]" : "bg-[#eeddd6] text-primary")}>{children}</span>;
}

export function BookingWizard(props: { venues: Venue[]; packages: Pkg[]; items: MenuItem[]; discountPct: number; standaloneCharge: number; today: string; nowMs: number }) {
  const { venues, packages, items, discountPct, standaloneCharge, today, nowMs } = props;
  const [step, setStep] = useState(1);
  const [move, setMove] = useState("enter"); // steps slide in from the side you are heading to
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
  const top = useRef<HTMLDivElement>(null);
  const shown = useRef(1);

  function go(n: number) {
    setMove(n > step ? "enter from-right" : "enter from-left");
    setStep(n);
  }

  // A new step starts at its top, for the eye and for the keyboard.
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    window.scrollTo(0, 0);
    top.current?.focus({ preventScroll: true });
  }, [step]);

  function open(n: number) {
    setError(null);
    go(n);
  }

  /** Says what is wrong and puts the cursor in the field that needs it. */
  function ask(message: string, field?: string) {
    setError(message);
    if (field) document.getElementById(field)?.focus();
  }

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
      if (!name.trim()) return ask("Give your event a name, e.g. “Mehndi at Gulberg Hall”.", "b-name");
      if (!day || day < today) return ask("Choose an event date from today onwards.", "b-day");
      if (!start) return ask("Choose a start time.", "b-start");
      if (!end) return ask("Choose an end time.", "b-end");
      if (end === start) return ask("The end time must be different from the start time.", "b-end");
      if (hoursAway <= 0) return ask("That start time has already passed. Choose a later time or date.", "b-start");
      if (!Number.isInteger(guests) || guests < 1) return ask("Enter the number of guests.", "b-guests");
      if (kind === "Private" && !venue) return ask("Choose a venue.", "b-venue");
      if (kind === "Private" && venue && guests > venue.capacity) return ask(`${venue.venue_name} holds up to ${venue.capacity} guests. Choose a larger venue or fewer guests.`, "b-guests");
      if (kind === "Catering Only" && !address.trim()) return ask("Enter the address where the food should be served.", "b-address");
      if (kind === "Catering Only" && !catering) return setError("Catering Only needs a menu: choose a package or a custom menu.");
      return go(catering ? 2 : 3);
    }
    if (step === 2) {
      if (dishes.length === 0) return setError("Choose at least one dish.");
      if (late && pkg) {
        const missing = CATEGORIES.filter((c) => countOf(c.key) !== c.count(pkg));
        if (missing.length) return setError(`Your event is less than 72 hours away, so the full menu is needed now: choose ${missing.map((c) => `${c.count(pkg)} ${c.label.toLowerCase()}`).join(", ")}.`);
      }
      return go(3);
    }
  }

  const grouped = (cat: MenuItem["category"]) => items.filter((i) => i.category === cat);

  const chooseMenu = (m: MenuChoice) => {
    if (m === menu) return;
    setError(null);
    setMenu(m);
    setChosen([]);
  };
  const menuNote = pkg
    ? `${pkr(pkg.price_per_item)} per dish per guest · ${pkg.starter_count} starters, ${pkg.main_count} mains, ${pkg.dessert_count} dessert${pkg.dessert_count === 1 ? "" : "s"}, up to ${pkg.live_counter_count} live counter${pkg.live_counter_count === 1 ? "" : "s"}.`
    : menu === "custom"
      ? "Each dish has its own per-guest price. Live counters are a flat fee."
      : "Venue booking only.";

  return (
    <div ref={top} tabIndex={-1} aria-label={`Step ${step} of 3: ${STEPS[step - 1]}`} role="group" className="flex flex-col gap-4 outline-none">
      <Steps step={step} skipMenu={!catering} onOpen={open} />

      {step === 1 && (
        <div className={cx(move, "flex flex-col gap-4")}>
          <Card title="Event details">
            <div className="flex flex-col gap-3 sm:flex-row">
              <Choice on={kind === "Private"} onClick={() => setKind("Private")}>Private event</Choice>
              <Choice on={kind === "Catering Only"} onClick={() => { setKind("Catering Only"); if (menu === "none") chooseMenu(packages[0]?.package_id ?? "custom"); }}>Catering Only</Choice>
            </div>
            <Field label="Event name"><Input id="b-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mehndi at Gulberg Hall" maxLength={150} /></Field>
            <div className={fieldRow}>
              <Field label="Event date"><Input id="b-day" type="date" min={today} value={day} onChange={(e) => setDay(e.target.value)} /></Field>
              <Field label="Start time"><Input id="b-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
              <Field label="End time" hint={start && end && end < start ? "Ends after midnight" : undefined}><Input id="b-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
              <Field label="Guest count"><Input id="b-guests" type="number" inputMode="numeric" min={1} step={1} value={guests || ""} onChange={(e) => setGuests(Number(e.target.value))} /></Field>
            </div>
            <div className={fieldRow}>
              <Field label="Private · Venue">
                <Select id="b-venue" disabled={kind !== "Private"} value={venueId} onChange={(e) => setVenueId(Number(e.target.value))}>
                  {venues.map((v) => <option key={v.venue_id} value={v.venue_id}>{v.venue_name}, {v.city} · up to {v.capacity} guests</option>)}
                </Select>
              </Field>
              <Field label="Catering Only · Service address">
                <Input id="b-address" disabled={kind !== "Catering Only"} maxLength={255} value={address} onChange={(e) => setAddress(e.target.value)} placeholder={kind === "Catering Only" ? "Street address, area, city" : "Shown for Catering Only; no venue"} />
              </Field>
            </div>
            <Note>A venue cannot be double booked on the same date. Private events may be booked without catering.</Note>
          </Card>
          <Card title="Package or custom menu">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              {packages.map((p) => (
                <Choice key={p.package_id} on={menu === p.package_id} onClick={() => chooseMenu(p.package_id)}>{p.package_name}</Choice>
              ))}
              <Choice on={menu === "custom"} onClick={() => chooseMenu("custom")}>Custom menu</Choice>
              <Choice on={menu === "none"} disabled={kind === "Catering Only"} onClick={() => chooseMenu("none")}>No catering</Choice>
            </div>
            <p key={String(menu)} className="pop num text-[13px] leading-[18px] text-muted">{menuNote}</p>
          </Card>
          <ActionBar total={pkr(bill.total)} error={error}>
            <Button type="button" onClick={next}>{catering ? "Continue to menu" : "Review price"}</Button>
          </ActionBar>
        </div>
      )}

      {step === 2 && (
        <div className={cx(move, "flex flex-col gap-4")}>
          {late && pkg && <Note tone="error">Your event is less than 72 hours away, so the full menu is needed now.</Note>}
          <Card title={pkg ? `${pkg.package_name} package` : "Custom menu"}>
            {CATEGORIES.map((c) => (
              <fieldset key={c.key} className="mt-1 min-w-0">
                <legend className="float-left mb-2 text-[15px] font-semibold leading-6">{c.label}</legend>
                <div className="mb-2 flex justify-end">
                  <Count full={pkg ? countOf(c.key) === c.count(pkg) : false}>
                    {pkg ? `${countOf(c.key)} of ${c.count(pkg)} selected` : `${countOf(c.key)} selected`}
                  </Count>
                </div>
                <div className="clear-both grid gap-2 sm:grid-cols-2 sm:gap-3 xl:grid-cols-3">
                  {grouped(c.key).map((i) => {
                    const on = chosen.includes(i.item_id);
                    return (
                      <Choice key={i.item_id} on={on} shape="tick" onClick={() => toggleItem(i)}>
                        {i.item_name}
                        {!pkg && <span className={cx("num font-normal", on ? "text-nav-ink" : "text-muted")}> · {pkr(i.price_per_head ?? 0)}/guest</span>}
                      </Choice>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </Card>
          <Card title="Live Counters" right={<Count>{pkg ? `${counters.length} of up to ${pkg.live_counter_count}` : `${counters.length} selected`}</Count>}>
            <div className="grid gap-2 sm:grid-cols-2 sm:gap-3">
              {grouped("Live Counter").map((i) => {
                const on = chosen.includes(i.item_id);
                return (
                  <Choice key={i.item_id} on={on} shape="tick" onClick={() => toggleItem(i)}>
                    {i.item_name}<span className={cx("num font-normal", on ? "text-nav-ink" : "text-muted")}> · {pkr(i.flat_fee ?? 0)} flat</span>
                  </Choice>
                );
              })}
            </div>
            <Note>Each live counter is a flat fee, not a per-guest charge.</Note>
          </Card>
          <ActionBar total={pkr(bill.total)} error={error} back={<Button type="button" kind="secondary" onClick={() => open(1)}>Back</Button>}>
            <Button type="button" onClick={next}>Review price</Button>
          </ActionBar>
        </div>
      )}

      {step === 3 && (
        <ActionForm action={createBooking} className={cx(move, "flex flex-col gap-4")}>
          {Object.entries({
            event_type: kind, event_name: name.trim(), day, start, end, guests: String(guests),
            venue_id: kind === "Private" ? String(venueId) : "", address: kind === "Catering Only" ? address.trim() : "",
            menu: String(menu), items: chosen.join(","),
          }).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <Card title={name.trim()} right={<Count>{kind}</Count>}>
            <p className="num text-[13px] leading-5 text-muted">
              {new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`))}
              {" · "}{start} – {end}{end < start ? " (next day)" : ""} PKT · {guests} guests · {kind === "Private" ? venue?.venue_name : address.trim()}
            </p>
            {catering && <p className="text-[13px] leading-5"><span className="font-semibold">{pkg ? `${pkg.package_name} package` : "Custom menu"}:</span> {chosenItems.map((i) => i.item_name).join(" · ")}</p>}
          </Card>
          <Card title="Estimated total" right={<Count>PKR · estimate</Count>}>
            <dl className="num flex flex-col text-[15px]">
              <Row label={kind === "Private" ? `Booking fee · ${venue?.venue_name ?? ""}` : "Standalone service charge (quoted, may be adjusted)"} value={pkr(bill.fee)} />
              {catering && (
                <Row
                  label={`Food · (${guests} guests + ${bill.bufferPct}% buffer = ${bill.billed}) × ${pkr(bill.rate)} per guest${pkg ? ` (${dishes.length} dishes × ${pkr(pkg.price_per_item)})` : ""}`}
                  value={pkr(bill.food)}
                />
              )}
              {counters.map((c) => <Row key={c.item_id} label={`Live counter · ${c.item_name}`} value={pkr(c.flat_fee ?? 0)} />)}
              {discountPct > 0 && <Row label={`Repeat-client discount · ${discountPct}%${catering ? " of fee, food and counters" : " of the booking fee"}`} value={`− ${pkr(bill.discount)}`} />}
              <div className="mt-1 flex flex-wrap justify-between gap-x-4 rounded bg-[#eddcd6] px-2.5 py-3 text-lg font-semibold">
                <dt>Estimated total</dt><dd>{pkr(bill.total)}</dd>
              </div>
            </dl>
          </Card>
          <Card title="How this estimate is calculated">
            {catering && <Note>Food buffer: 10% for 100 guests or more, 5% below 100. {guests} guests become {bill.billed} billable portions.</Note>}
            <Note>Repeat-client discount: 3% from your 3rd booking, 10% from your 5th{discountPct ? `. You get ${discountPct}%` : ""}.</Note>
            <Note>Payments: 30% advance once an event manager accepts the request, up to 80% when the guest count is confirmed (5 days before), and the rest on the event day.</Note>
          </Card>
          <ActionBar total={pkr(bill.total)} error={null} back={<Button type="button" kind="secondary" onClick={() => open(catering ? 2 : 1)}>Back</Button>}>
            <SubmitButton pendingText="Sending request…">Submit booking request</SubmitButton>
          </ActionBar>
        </ActionForm>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 rounded px-2.5 py-2 odd:bg-[#f9f1ed]">
      <dt>{label}</dt>
      <dd className="whitespace-nowrap font-semibold">{value}</dd>
    </div>
  );
}
