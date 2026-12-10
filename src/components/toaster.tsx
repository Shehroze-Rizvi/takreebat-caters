"use client";

import { useEffect, useState } from "react";
import { AlertIcon, CheckIcon, CloseIcon } from "./icons";
import type { Flash } from "@/lib/flash";
import { cx } from "./ui";

let shown = 0; // newest message already displayed

/**
 * Shows the message a server action left behind (see lib/flash.ts) and clears
 * its cookie. Confirmations leave by themselves; errors stay until dismissed.
 */
export function Toaster({ flash }: { flash: Flash | null }) {
  const [toasts, setToasts] = useState<Flash[]>([]);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => {
      document.cookie = "tc_flash=; Max-Age=0; path=/";
      if (flash.id <= shown) return;
      shown = flash.id;
      // A dialog opened by the address shows its own error, right where the person is looking.
      const params = new URLSearchParams(window.location.search);
      if (flash.tone === "error" && (params.has("review") || params.has("cancel"))) return;
      setToasts((list) => [...list.filter((x) => x.tone !== "error"), flash].slice(-3));
    }, 0);
    return () => clearTimeout(t);
  }, [flash]);

  return (
    <div className="pointer-events-none fixed inset-x-4 top-[78px] z-30 flex flex-col items-end gap-2 sm:left-auto sm:right-6" role="region" aria-label="Notifications" aria-live="polite">
      {toasts.map((t) => (
        <Toast key={t.id} toast={t} onGone={() => setToasts((list) => list.filter((x) => x.id !== t.id))} />
      ))}
    </div>
  );
}

function Toast({ toast, onGone }: { toast: Flash; onGone: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const [held, setHeld] = useState(false);
  const isError = toast.tone === "error";

  // Confirmations leave by themselves (not while pointed at); errors wait to be dismissed.
  useEffect(() => {
    if (isError || held || leaving) return;
    const t = setTimeout(() => setLeaving(true), 5000);
    return () => clearTimeout(t);
  }, [isError, held, leaving]);

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(onGone, 180);
    return () => clearTimeout(t);
  }, [leaving, onGone]);

  return (
    <div
      role={isError ? "alert" : undefined}
      data-leaving={leaving || undefined}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className={cx(
        "toast pointer-events-auto flex w-full max-w-[400px] items-start gap-2.5 rounded-xl border bg-surface py-3 pl-3.5 pr-2.5 text-[13px] leading-[18px] shadow-[0_12px_32px_rgb(38_20_31/0.16)]",
        isError ? "border-[#e6bdb6]" : "border-line",
      )}
    >
      <span className={cx("mt-px rounded-full p-0.5", isError ? "text-danger" : "bg-[#dce8db] text-[#345141]")}>{isError ? <AlertIcon /> : <CheckIcon />}</span>
      <p className="min-w-0 flex-1 pt-0.5 font-semibold">{toast.text}</p>
      <button type="button" onClick={() => setLeaving(true)} aria-label="Dismiss" className="btn rounded-md p-1 text-muted hover:bg-soft hover:text-ink"><CloseIcon /></button>
    </div>
  );
}
