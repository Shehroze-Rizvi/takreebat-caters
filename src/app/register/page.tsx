import { register } from "@/app/actions";
import { Wordmark } from "@/components/app-shell";
import { SubmitButton } from "@/components/form-bits";
import { ButtonLink, Card, Field, Flash, Input, PageHeading } from "@/components/ui";

// Screen 02B · Client registration
export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const sp = await searchParams;
  const v = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between border-b border-line bg-surface px-7 py-3.5">
        <Wordmark href="/login" />
        <span className="text-[13px] text-muted">Event Catering Management System</span>
      </header>
      <div className="flex flex-1">
        <aside className="sidebar hidden w-[400px] shrink-0 flex-col gap-4 px-6 py-8 text-on-primary md:flex">
          <p className="eyebrow text-accent">Takreebat / Pakistan</p>
          <h2 className="font-display text-[32px] font-bold leading-[38px]">Event Catering Management System</h2>
          <p className="text-[13px] text-nav-ink">Private events · Public events · Catering</p>
        </aside>
        <main className="flex-1 px-9 py-[26px]">
          <PageHeading eyebrow="New account" title="Client registration" subtitle="Create an account to request an event or catering." />
          <Flash error={sp.error} />
          <Card title="Account details">
            <form action={register} className="flex flex-col gap-3">
              <div className="flex gap-3">
                <Field label="Full name"><Input name="full_name" required defaultValue={v("full_name")} placeholder="Ayesha Khan" autoComplete="name" /></Field>
                <Field label="Phone"><Input name="phone" required defaultValue={v("phone")} placeholder="03XX XXXXXXX" autoComplete="tel" /></Field>
              </div>
              <div className="flex gap-3">
                <Field label="CNIC"><Input name="cnic" required defaultValue={v("cnic")} placeholder="#####-#######-#" pattern="\d{5}-\d{7}-\d" title="12345-1234567-1" /></Field>
                <Field label="Email"><Input name="email" type="email" required defaultValue={v("email")} placeholder="ayesha@example.com" autoComplete="email" /></Field>
              </div>
              <Field label="Address"><Input name="address" required defaultValue={v("address")} placeholder="Street address, area, city" autoComplete="street-address" /></Field>
              <div className="flex gap-3">
                <Field label="Password"><Input name="password" type="password" required minLength={8} placeholder="At least 8 characters" autoComplete="new-password" /></Field>
                <Field label="Confirm password"><Input name="confirm" type="password" required minLength={8} placeholder="Re-enter your password" autoComplete="new-password" /></Field>
              </div>
              <div className="flex gap-3">
                <SubmitButton pendingText="Creating account…">Register</SubmitButton>
                <ButtonLink href="/login" kind="ghost">Back to login</ButtonLink>
              </div>
              <p className="text-xs text-muted">Format note: enter the 13-digit CNIC with dashes, as shown above.</p>
            </form>
          </Card>
        </main>
      </div>
    </div>
  );
}
