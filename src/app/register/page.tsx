import { register } from "@/app/actions";
import { Wordmark } from "@/components/app-shell";
import { Rosette } from "@/components/logo";
import { ActionForm, SubmitButton } from "@/components/form-bits";
import { ButtonLink, Card, Field, Input, PageHeading, fieldRow } from "@/components/ui";

// Screen 02B · Client registration
export const metadata = { title: "Client registration" };

export default function RegisterPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between border-b border-line bg-surface px-4 py-[9.5px] md:px-7">
        <Wordmark href="/login" />
        <span className="hidden text-[13px] text-muted sm:inline">Event Catering Management System</span>
      </header>
      <div className="flex flex-1">
        <aside className="logo-draw sidebar hidden w-[400px] shrink-0 flex-col gap-4 px-6 py-8 text-on-primary xl:flex">
          <Rosette className="mb-4 w-[168px] text-[#f3d9bf] [--logo-accent:var(--color-accent)]" />
          <p className="eyebrow text-accent">Takreebat / Pakistan</p>
          <h2 className="font-display text-[32px] font-bold leading-[38px]">Event Catering Management System</h2>
          <p className="text-[13px] text-nav-ink">Private events · Public events · Catering</p>
        </aside>
        <main className="min-w-0 flex-1 px-4 py-[26px] md:px-9">
          <PageHeading eyebrow="New account" title="Client registration" subtitle="Create an account to request an event or catering." />
          <Card title="Account details">
            <ActionForm action={register} className="flex flex-col gap-3">
              <div className={fieldRow}>
                <Field label="Full name"><Input name="full_name" required placeholder="Ayesha Khan" autoComplete="name" /></Field>
                <Field label="Phone"><Input name="phone" required placeholder="03XX XXXXXXX" autoComplete="tel" /></Field>
              </div>
              <div className={fieldRow}>
                <Field label="CNIC"><Input name="cnic" required placeholder="#####-#######-#" pattern="\d{5}-\d{7}-\d" title="13 digits with dashes: 12345-1234567-1" inputMode="numeric" /></Field>
                <Field label="Email"><Input name="email" type="email" required placeholder="ayesha@example.com" autoComplete="email" /></Field>
              </div>
              <Field label="Address"><Input name="address" required placeholder="Street address, area, city" autoComplete="street-address" /></Field>
              <div className={fieldRow}>
                <Field label="Password"><Input name="password" type="password" required minLength={8} placeholder="At least 8 characters" autoComplete="new-password" /></Field>
                <Field label="Confirm password"><Input name="confirm" type="password" required minLength={8} placeholder="Re-enter your password" autoComplete="new-password" /></Field>
              </div>
              <div className="flex gap-3">
                <SubmitButton pendingText="Creating account…">Register</SubmitButton>
                <ButtonLink href="/login" kind="ghost">Back to login</ButtonLink>
              </div>
              <p className="text-xs text-muted">Format note: enter the 13-digit CNIC with dashes, as shown above.</p>
            </ActionForm>
          </Card>
        </main>
      </div>
    </div>
  );
}
