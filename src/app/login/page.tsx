import { Fragment, type CSSProperties } from "react";
import { redirect } from "next/navigation";
import { login } from "@/app/actions";
import { Wordmark } from "@/components/app-shell";
import { ActionForm, SubmitButton } from "@/components/form-bits";
import { ButtonLink, Field, Input } from "@/components/ui";
import { getSession, homeFor } from "@/lib/session";
import { Hero } from "./hero";
import { Illustration } from "./illustration";

/** Text whose words rise into place one after another. */
function Words({ children }: { children: string }) {
  return children.split(" ").map((w, i) => (
    <Fragment key={i}>
      {i > 0 && " "}
      <span className="word"><span style={{ "--i": i } as CSSProperties}>{w}</span></span>
    </Fragment>
  ));
}

// Screen 02A · Login
export const metadata = { title: "Log in" };

export default async function LoginPage() {
  const s = await getSession();
  if (s) redirect(homeFor(s.role));

  return (
    <div className="flex min-h-screen gap-6 p-4 sm:p-6">
      <main className="flex min-w-0 flex-1 flex-col px-2 py-5 sm:px-14">
        <div className="logo-draw w-fit"><Wordmark href="/login" large /></div>
        <div className="enter flex w-full max-w-[452px] flex-1 flex-col justify-center gap-6 py-10">
          <div className="flex flex-col gap-2">
            <p className="eyebrow text-primary">Account access</p>
            <h1 className="font-display text-[56px] font-bold leading-[64px] tracking-[-1.2px]"><Words>Log in</Words></h1>
            <p className="text-[15px] text-muted">Sign in to your Takreebat account.</p>
          </div>
          <ActionForm action={login} className="cascade flex flex-col gap-4">
            <h2 className="text-[15px] font-semibold">Account credentials</h2>
            <Field label="Email">
              <Input type="email" name="email" required autoComplete="email" placeholder="you@example.com" className="py-3 text-sm" />
            </Field>
            <Field label="Password">
              <Input type="password" name="password" required autoComplete="current-password" placeholder="Your password" className="py-3 text-sm" />
            </Field>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <SubmitButton className="py-3.5 text-sm" pendingText="Signing in…">Log in</SubmitButton>
              <ButtonLink href="/register" kind="secondary" className="border border-field bg-surface py-3.5 text-sm text-primary">
                Create a client account
              </ButtonLink>
            </div>
          </ActionForm>
          <p className="text-xs leading-4 text-muted">Staff and clients use the same login. Your role decides which workspace opens.</p>
        </div>
      </main>
      <Hero className="hero sidebar hidden w-1/2 max-w-[740px] flex-col rounded-3xl px-[54px] py-14 text-on-primary lg:flex">
        <p className="eyebrow text-accent">Takreebat / Pakistan</p>
        <div className="mt-4"><Illustration /></div>
        <h2 className="mt-auto pt-6 font-display text-[44px] font-bold leading-[52px] text-balance min-[1400px]:text-[64px] min-[1400px]:leading-[72px]"><Words>Catering & Event Management</Words></h2>
        <p className="mt-6 text-[15px] text-nav-ink">Private events · Public events · Catering</p>
        <div className="relative mt-12 pt-6">
          <span aria-hidden="true" className="rule absolute inset-x-0 top-0 h-px bg-white/15" />
          <p className="eyebrow text-accent">Our services</p>
          <div className="services mt-3 grid grid-cols-3 gap-3 text-[13px] font-semibold">
            <span>01&nbsp;&nbsp;Event planning</span>
            <span>02&nbsp;&nbsp;Menu selection</span>
            <span>03&nbsp;&nbsp;Catering service</span>
          </div>
        </div>
      </Hero>
    </div>
  );
}
