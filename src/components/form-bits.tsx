"use client";

import { useFormStatus } from "react-dom";
import type { ComponentProps } from "react";
import { buttonClass, type ButtonKind } from "./ui";

/** Submit button that disables itself while its form's server action runs. */
export function SubmitButton({ kind = "primary", pendingText, children, className, ...props }: ComponentProps<"button"> & { kind?: ButtonKind; pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending || props.disabled} className={buttonClass(kind, className)} {...props}>
      {pending ? (pendingText ?? "Saving…") : children}
    </button>
  );
}

/** Submit button that asks for confirmation first (for irreversible actions). */
export function ConfirmButton({ message, ...props }: ComponentProps<typeof SubmitButton> & { message: string }) {
  return (
    <SubmitButton
      {...props}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    />
  );
}
