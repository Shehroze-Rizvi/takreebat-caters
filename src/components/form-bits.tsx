"use client";

import { createContext, startTransition, useActionState, useContext, useEffect, useId, useRef } from "react";
import { useFormStatus } from "react-dom";
import type { ComponentProps, ReactNode } from "react";
import type { FormState } from "@/lib/form-state";
import { AlertIcon, Spinner } from "./icons";
import { Button, buttonClass, cx, type ButtonKind } from "./ui";

const FormPending = createContext(false);

/**
 * Submit button. While its form's server action runs it is disabled and shows
 * a spinner in place of the label, keeping its width so nothing shifts. With
 * several submit buttons in one form, only the pressed one spins.
 */
export function SubmitButton({ kind = "primary", pendingText = "Saving…", children, className, disabled, ...props }: ComponentProps<"button"> & { kind?: ButtonKind; pendingText?: string }) {
  const status = useFormStatus();
  const formPending = useContext(FormPending);
  const pending = status.pending || formPending;
  const pressed = props.name
    ? status.data?.get(props.name) === String(props.value)
    : typeof props.formAction === "function"
      ? status.action === props.formAction
      : true;
  const busy = pending && pressed;
  return (
    <button type="submit" {...props} disabled={disabled || pending} aria-busy={busy || undefined} className={buttonClass(kind, cx("relative", className))}>
      <span className={cx("inline-flex items-center gap-2", busy && "opacity-0")}>{children}</span>
      {busy && (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner />
          <span className="sr-only">{pendingText}</span>
        </span>
      )}
    </button>
  );
}

/**
 * Submit button that asks first, in a dialog styled like the rest of the app.
 * Without JavaScript it is an ordinary submit button.
 */
export function ConfirmButton({ title, message, confirmLabel, danger, ...props }: ComponentProps<typeof SubmitButton> & { title: string; message: ReactNode; confirmLabel: string; danger?: boolean }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  return (
    <>
      <SubmitButton
        {...props}
        ref={trigger}
        onClick={(e) => {
          e.preventDefault();
          const form = e.currentTarget.form;
          if (form && !props.formNoValidate && !form.reportValidity()) return;
          dialog.current?.showModal();
        }}
      />
      <dialog
        ref={dialog}
        className="dialog w-[440px]"
        aria-labelledby={`${id}-t`}
        aria-describedby={`${id}-d`}
        onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}
      >
        <div className="flex flex-col gap-3 p-6">
          <h2 id={`${id}-t`} className="font-display text-[22px] font-bold leading-7">{title}</h2>
          <div id={`${id}-d`} className="text-[14px] leading-5 text-muted">{message}</div>
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" kind="secondary" onClick={() => dialog.current?.close()}>Go back</Button>
            <Button
              type="button"
              kind={danger ? "dangerSolid" : "primary"}
              onClick={() => {
                dialog.current?.close();
                trigger.current?.form?.requestSubmit(trigger.current);
              }}
            >
              {confirmLabel}
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}

/**
 * Form for longer entries. If the server refuses, the message appears at the
 * top of the form and everything the person typed stays where it was.
 */
export function ActionForm({ action, children, className }: { action: (state: FormState, form: FormData) => Promise<FormState>; children: ReactNode; className?: string }) {
  const [state, run, pending] = useActionState(action, null);
  const message = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state) message.current?.focus();
  }, [state]);
  return (
    <form
      action={run}
      className={className}
      onSubmit={(e) => {
        // Submitting through a transition keeps React from clearing the fields.
        e.preventDefault();
        const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => run(data));
      }}
    >
      {state && (
        <div ref={message} tabIndex={-1} role="alert" className="pop flex scroll-mt-24 outline-none items-start gap-2 rounded-md bg-danger-soft px-3 py-2.5 text-[13px] font-semibold leading-[18px] text-danger">
          <span className="mt-px"><AlertIcon /></span>
          {state.error}
        </div>
      )}
      <FormPending value={pending}>{children}</FormPending>
    </form>
  );
}
