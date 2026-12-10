"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/form-bits";
import { Mark } from "@/components/icons";
import { Button, ButtonLink, Card, Field, Input, Note, Select, cx, fieldRow } from "@/components/ui";
import type { FormState } from "@/lib/form-state";

export type Option = { id: number; label: string };
export type VenueOpt = { venue_id: number; venue_name: string; city: string; capacity: number; rental_fee: number };
export type PkgOpt = { package_id: number; package_name: string; summary: string };
export type DishOpt = { item_id: number; item_name: string; category: string; price: string };
export type EventValues = {
  event_id?: number; event_type: "Private" | "Public" | "Catering Only"; event_name: string; client_id: number | null;
  venue_id: number | null; service_address: string; day: string; start: string; end: string; max_guests: number | null;
  booking_fee: number | null; ticket_price: number | null;
};

const HELP = "Private: client and venue; catering optional. Public: no client; tickets use QR codes. Catering Only: delivery address instead of venue.";

export function EventForm(props: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  initial: EventValues;
  clients: Option[];
  venues: VenueOpt[];
  packages: PkgOpt[];
  dishes: DishOpt[];
  standaloneCharge: number;
  editing: boolean;
  today: string;
}) {
  const { action, initial, clients, venues, packages, dishes, standaloneCharge, editing, today } = props;
  const [type, setType] = useState(initial.event_type);
  const [venueId, setVenueId] = useState<number | "">(initial.venue_id ?? venues[0]?.venue_id ?? "");
  const [clientMode, setClientMode] = useState<"existing" | "new">(clients.length ? "existing" : "new");
  const [menu, setMenu] = useState<string>(type === "Catering Only" ? String(packages[0]?.package_id ?? "custom") : "none");
  const venue = venues.find((v) => v.venue_id === venueId);
  const feeDefault = initial.booking_fee ?? (type === "Private" ? venue?.rental_fee ?? null : type === "Catering Only" ? standaloneCharge : null);

  return (
    <ActionForm action={action} className="enter flex flex-col gap-4">
      {initial.event_id && <input type="hidden" name="event_id" value={initial.event_id} />}
      <input type="hidden" name="event_type" value={type} />
      <Card title="Event type">
        <div className={fieldRow}>
          {(["Private", "Public", "Catering Only"] as const).map((t) => (
            <button
              key={t}
              type="button"
              disabled={editing}
              aria-pressed={type === t}
              onClick={() => { setType(t); if (t === "Catering Only" && menu === "none") setMenu(String(packages[0]?.package_id ?? "custom")); }}
              className={cx("btn flex flex-1 items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] font-semibold", type === t ? "!bg-primary !text-on-primary" : "bg-soft enabled:hover:bg-[#e8dcd3]")}
            >
              <Mark on={type === t} />{t}
            </button>
          ))}
        </div>
        <Note>{editing ? "The event type cannot change after booking. " : ""}{HELP}</Note>
      </Card>

      <Card title="Event details">
        <div className={fieldRow}>
          <Field label="Event name"><Input name="event_name" required maxLength={150} defaultValue={initial.event_name} placeholder="e.g. Nikkah reception" /></Field>
          <Field label="Client · Private or Catering Only">
            {editing || type === "Public" ? (
              <Input disabled value={type === "Public" ? "Not required for this type" : clients.find((c) => c.id === initial.client_id)?.label ?? ""} />
            ) : (
              <div className="flex gap-2">
                <Select name="client_id" disabled={clientMode === "new"} defaultValue={initial.client_id ?? ""} className="flex-1">
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </Select>
                <Button type="button" kind="secondary" onClick={() => setClientMode(clientMode === "new" ? "existing" : "new")}>
                  {clientMode === "new" ? "Pick existing" : "Walk-in client"}
                </Button>
              </div>
            )}
          </Field>
        </div>
        {!editing && type !== "Public" && clientMode === "new" && (
          <div className="pop flex flex-col gap-2 rounded-lg border border-line p-3">
            <input type="hidden" name="new_client" value="1" />
            <p className="text-[13px] font-semibold">New walk-in / phone client (no login)</p>
            <div className={fieldRow}>
              <Field label="Full name"><Input name="nc_name" required /></Field>
              <Field label="Phone"><Input name="nc_phone" required /></Field>
              <Field label="CNIC"><Input name="nc_cnic" required pattern="\d{5}-\d{7}-\d" placeholder="#####-#######-#" /></Field>
            </div>
            <Field label="Address"><Input name="nc_address" required /></Field>
          </div>
        )}
        <div className={fieldRow}>
          <Field label="Venue · Private or Public">
            <Select name="venue_id" disabled={type === "Catering Only"} value={venueId} onChange={(e) => setVenueId(Number(e.target.value))}>
              {venues.map((v) => <option key={v.venue_id} value={v.venue_id}>{v.venue_name}, {v.city} · {v.capacity} guests</option>)}
            </Select>
          </Field>
          <Field label="Delivery address · Catering Only">
            <Input name="service_address" disabled={type !== "Catering Only"} required={type === "Catering Only"} defaultValue={initial.service_address} placeholder={type === "Catering Only" ? "Street address, area, city" : "Not required for this type"} />
          </Field>
        </div>
        <div className={fieldRow}>
          <Field label="Date"><Input type="date" name="day" required min={editing ? undefined : today} defaultValue={initial.day} /></Field>
          <Field label="Start time"><Input type="time" name="start" required defaultValue={initial.start} /></Field>
          <Field label="End time" hint="Past midnight is fine"><Input type="time" name="end" required defaultValue={initial.end} /></Field>
        </div>
        <div className={fieldRow}>
          <Field label="Maximum guests" hint={venue && type !== "Catering Only" ? `${venue.venue_name} holds ${venue.capacity}` : undefined}>
            <Input type="number" name="max_guests" min={1} disabled={type === "Catering Only"} required={type !== "Catering Only"} defaultValue={initial.max_guests ?? ""} />
          </Field>
          <Field label="Booking fee" hint={type === "Private" ? "Defaults to the venue rental fee" : type === "Catering Only" ? "Standalone service charge" : undefined}>
            <Input key={`${type}-${venueId}`} type="number" name="booking_fee" min={0} disabled={type === "Public"} required={type !== "Public"} defaultValue={type === "Public" ? "" : feeDefault ?? ""} placeholder={type === "Public" ? "Not applicable" : "PKR"} />
          </Field>
          <Field label="Ticket price · Public only">
            <Input type="number" name="ticket_price" min={0} disabled={type !== "Public"} required={type === "Public"} defaultValue={initial.ticket_price ?? ""} placeholder={type === "Public" ? "PKR" : "Not applicable"} />
          </Field>
        </div>
      </Card>

      {!editing && (
        <Card title="Catering" right={type === "Catering Only" ? <span className="text-xs font-semibold text-primary">Required for Catering Only</span> : undefined}>
          <div className={fieldRow}>
            <Field label="Menu">
              <Select name="menu" value={menu} onChange={(e) => setMenu(e.target.value)}>
                {type !== "Catering Only" && <option value="none">No catering</option>}
                {packages.map((p) => <option key={p.package_id} value={p.package_id}>{p.package_name} package · {p.summary}</option>)}
                <option value="custom">Custom menu</option>
              </Select>
            </Field>
            <Field label="Guest count to feed"><Input type="number" name="guest_count" min={1} disabled={menu === "none"} required={menu !== "none"} /></Field>
          </div>
          {menu !== "none" && (
            <div className="pop grid gap-x-4 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
              {["Starter", "Main", "Dessert", "Live Counter"].map((cat) => (
                <fieldset key={cat} className="flex flex-col gap-1.5">
                  <legend className="mb-1 text-xs font-semibold text-muted">{cat === "Live Counter" ? "Live counters" : `${cat}s`}</legend>
                  {dishes.filter((d) => d.category === cat).map((d) => (
                    <label key={d.item_id} className="-mx-1.5 flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-[13px] transition-colors duration-150 hover:bg-tint">
                      <input type="checkbox" name="items" value={d.item_id} className="h-4 w-4 shrink-0 accent-primary" />
                      <span>{d.item_name}{menu === "custom" || cat === "Live Counter" ? <span className="text-muted">· {d.price}</span> : null}</span>
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
          )}
          <Note>Package counts are checked when the menu is confirmed. Inside 72 hours of the event the full menu is needed now.</Note>
        </Card>
      )}

      <div className="flex justify-between">
        <ButtonLink href={initial.event_id ? `/manager/events/${initial.event_id}` : "/manager"} kind="secondary">Back</ButtonLink>
        <SubmitButton pendingText="Saving…">{editing ? "Save changes" : "Save event"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
