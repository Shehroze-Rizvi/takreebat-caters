import Link from "next/link";
import type { ReactNode } from "react";
import { signOut } from "@/app/actions";
import { readFlash } from "@/lib/flash";
import type { Session } from "@/lib/session";
import { NavLinks, type NavItem } from "./nav-links";
import { LogoMark } from "./logo";
import { Toaster } from "./toaster";
import { SubmitButton } from "./form-bits";

export function Wordmark({ href = "/", large = false }: { href?: string; large?: boolean }) {
  return (
    <Link href={href} aria-label="Takreebat Caters" className="wordmark flex items-center gap-3">
      <LogoMark className={`text-primary ${large ? "h-16 w-16" : "h-[42px] w-[42px]"}`} />
      <span className="flex flex-col gap-[5px] whitespace-nowrap">
        <span className={`font-display font-medium leading-none tracking-[0.1px] ${large ? "text-[29px]" : "text-[21px]"}`}>Takreebat</span>
        <span className={`font-semibold uppercase leading-none text-primary ${large ? "text-[11px] tracking-[7px]" : "text-[9px] tracking-[4.6px]"}`}>Caters</span>
      </span>
    </Link>
  );
}

/** Top bar + dark role sidebar + main workspace, as in every Figma screen. */
export async function AppShell({ session, workspace, nav, children }: { session: Session; workspace: string; nav: NavItem[]; children: ReactNode }) {
  const flash = await readFlash();
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-40 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-[13px] focus:font-semibold focus:text-on-primary">
        Skip to content
      </a>
      <header className="topbar sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-[9.5px] lg:px-7">
        <Wordmark />
        <div className="flex items-center gap-3">
          <span className="hidden text-sm font-semibold sm:inline">{session.name}</span>
          <span className="hidden whitespace-nowrap rounded-md bg-soft px-3 py-2 text-[13px] font-semibold leading-[17px] text-primary md:inline">{session.role}</span>
          <form action={signOut}>
            <SubmitButton kind="ghost" pendingText="Signing out…">Sign out</SubmitButton>
          </form>
        </div>
      </header>
      <div className="flex flex-1 flex-col lg:flex-row">
        <nav className="sidebar flex shrink-0 gap-3.5 overflow-x-auto [scrollbar-width:none] px-4 py-2.5 lg:sticky lg:top-[62px] lg:h-[calc(100dvh-62px)] lg:w-[232px] lg:flex-col lg:px-6 lg:py-7" aria-label={workspace}>
          <p className="eyebrow hidden text-accent lg:block">{workspace}</p>
          <NavLinks items={nav} />
        </nav>
        <main id="content" tabIndex={-1} className="min-w-0 flex-1 overflow-x-clip px-4 py-[26px] outline-none md:px-9">{children}</main>
      </div>
      <Toaster flash={flash} />
    </div>
  );
}
