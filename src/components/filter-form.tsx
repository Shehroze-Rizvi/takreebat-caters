"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useTransition, type ReactNode } from "react";
import { Spinner } from "./icons";
import { buttonClass, cx } from "./ui";

let refocus: { form: string; field: string } | null = null;

/**
 * Search / filter bar. Results update in place without reloading the page, a
 * changed drop-down applies at once, and typing applies on Enter or the button.
 * `defaults` are the values shown when the URL has none; `keep` is carried along unchanged.
 */
export function FilterForm({ action, defaults, keep = {}, label = "Filter", clearable = true, children, className }: { action: string; defaults: Record<string, string>; keep?: Record<string, string>; label?: string; clearable?: boolean; children: ReactNode; className?: string }) {
  const form = useRef<HTMLFormElement>(null);
  const name = `${action} ${Object.keys(defaults).join()}`;
  const router = useRouter();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const kept = new URLSearchParams(keep).toString();
  const changed = Object.entries(defaults).some(([k, v]) => (params.get(k) ?? v) !== v);

  // Keep the fields in step with the URL when the Back button or Clear is used.
  const current = new URLSearchParams(Object.entries(defaults).map(([k, v]) => [k, params.get(k) ?? v])).toString();
  useEffect(() => {
    for (const [k, v] of new URLSearchParams(current)) {
      const el = form.current?.elements.namedItem(k);
      if ((el instanceof HTMLInputElement || el instanceof HTMLSelectElement) && el.type !== "hidden" && el.value !== v) el.value = v;
    }
    // New results rebuild the page; put the cursor back in the field that was in use.
    if (refocus?.form === name) {
      const el = form.current?.elements.namedItem(refocus.field);
      if (el instanceof HTMLElement) el.focus({ preventScroll: true });
      refocus = null;
    }
  }, [current, name]);

  return (
    <form
      ref={form}
      action={action}
      className={cx("flex flex-col gap-3 md:flex-row md:items-end", className)}
      onChange={(e) => { if (e.target instanceof HTMLSelectElement) e.currentTarget.requestSubmit(); }}
      onSubmit={(e) => {
        e.preventDefault();
        const q = new URLSearchParams(keep);
        for (const [k, v] of new FormData(e.currentTarget)) if (typeof v === "string" && v.trim() && v !== defaults[k]) q.set(k, v.trim());
        const active = document.activeElement;
        refocus = (active instanceof HTMLInputElement || active instanceof HTMLSelectElement) && active.form === e.currentTarget ? { form: name, field: active.name } : null;
        const qs = q.toString();
        start(() => router.push(qs ? `${action}?${qs}` : action, { scroll: false }));
      }}
    >
      {Object.entries(keep).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      <div className="flex gap-2">
        <button className={buttonClass("secondary", "relative flex-1")} aria-busy={pending || undefined}>
          <span className={cx(pending && "opacity-0")}>{label}</span>
          {pending && <span className="absolute inset-0 flex items-center justify-center"><Spinner /></span>}
        </button>
        {clearable && changed && <Link href={kept ? `${action}?${kept}` : action} scroll={false} className={buttonClass("quiet")}>Clear</Link>}
      </div>
    </form>
  );
}
