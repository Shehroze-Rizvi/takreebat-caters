"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { CloseIcon } from "./icons";
import { buttonClass, type ButtonKind } from "./ui";

const Dismiss = createContext<() => void>(() => {});

/**
 * Dialog opened by the URL (?review=…, ?cancel=…, ?submitted=1). Native
 * <dialog>: focus stays inside, Escape and a click outside close it, and
 * closing replaces the URL so the Back button does not reopen it.
 */
export function Modal({ closeHref, labelledBy, width = 520, children }: { closeHref: string; labelledBy: string; width?: number; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    d.showModal();
    d.focus(); // start at the dialog itself, so its title is read first
    return () => d.close();
  }, []);

  const dismiss = () => {
    if (ref.current) ref.current.dataset.closing = "";
    router.replace(closeHref, { scroll: false });
  };

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-labelledby={labelledBy}
      className="dialog"
      style={{ width }}
      onCancel={(e) => {
        if (e.target !== ref.current) return; // a confirmation inside this dialog
        e.preventDefault();
        dismiss();
      }}
      onClick={(e) => { if (e.target === ref.current) dismiss(); }}
    >
      <div className="relative p-6">
        <button type="button" onClick={dismiss} aria-label="Close" className="btn absolute right-4 top-4 rounded-md p-1.5 text-muted hover:bg-soft hover:text-ink">
          <CloseIcon />
        </button>
        <Dismiss value={dismiss}>{children}</Dismiss>
      </div>
    </dialog>
  );
}

export function ModalClose({ kind = "ghost", children }: { kind?: ButtonKind; children: ReactNode }) {
  const dismiss = useContext(Dismiss);
  return <button type="button" onClick={dismiss} className={buttonClass(kind)}>{children}</button>;
}
