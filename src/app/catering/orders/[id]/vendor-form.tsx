"use client";

import { useState } from "react";
import { SubmitButton } from "@/components/form-bits";
import { Field, Input, Select } from "@/components/ui";
import { saveVendor } from "../actions";

/**
 * Who runs a live counter, and what Takreebat pays them. Choosing a vendor
 * makes the cost required. Give it a `key` made of the saved values, so the
 * fields always show what is stored.
 */
export function VendorForm({ orderId, itemId, vendorId, vendorCost, vendors, locked }: {
  orderId: number;
  itemId: number;
  vendorId: number | null;
  vendorCost: number | null;
  vendors: { vendor_id: number; vendor_name: string; speciality: string | null }[];
  locked: boolean;
}) {
  const [outside, setOutside] = useState(vendorId !== null);
  return (
    <form action={saveVendor} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <input type="hidden" name="order_id" value={orderId} />
      <input type="hidden" name="item_id" value={itemId} />
      <Field label="Outside vendor">
        <Select name="vendor_id" defaultValue={vendorId ?? ""} disabled={locked} onChange={(e) => setOutside(e.target.value !== "")}>
          <option value="">In-house kitchen</option>
          {vendors.map((v) => <option key={v.vendor_id} value={v.vendor_id}>{v.vendor_name} · {v.speciality}</option>)}
        </Select>
      </Field>
      <Field label="Vendor cost">
        <Input type="number" name="vendor_cost" min={0} defaultValue={vendorCost ?? ""} disabled={locked || !outside} required={outside} placeholder={outside ? "PKR" : "Not needed"} />
      </Field>
      <SubmitButton kind="secondary" disabled={locked}>Save vendor</SubmitButton>
    </form>
  );
}
