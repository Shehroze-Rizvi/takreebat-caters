import Link from "next/link";
import type { ReactNode } from "react";
import { signOut } from "@/app/actions";
import type { Session } from "@/lib/session";
import { NavLinks, type NavItem } from "./nav-links";

export function Wordmark({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-3">
      <span className="rounded-lg bg-primary px-3 py-2 text-[13px] font-semibold leading-[17px] text-on-primary">TC</span>
      <span className="font-display text-[22px] font-bold leading-[29px]">Takreebat Caters</span>
    </Link>
  );
}

/** Top bar + dark role sidebar + main workspace, as in every Figma screen. */
export function AppShell({ session, workspace, nav, children }: { session: Session; workspace: string; nav: NavItem[]; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between border-b border-line bg-surface px-7 py-3.5">
        <Wordmark />
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold">{session.name}</span>
          <span className="rounded-md bg-soft px-3 py-2 text-[13px] font-semibold leading-[17px] text-primary">{session.role}</span>
          <form action={signOut}>
            <button className="rounded-md bg-soft px-3 py-2 text-[13px] font-semibold leading-[17px] text-primary hover:bg-[#e8dcd3]">Sign out</button>
          </form>
        </div>
      </header>
      <div className="flex flex-1">
        <nav className="sidebar flex w-[232px] shrink-0 flex-col gap-3.5 px-6 py-7" aria-label={workspace}>
          <p className="eyebrow text-accent">{workspace}</p>
          <NavLinks items={nav} />
        </nav>
        <main className="min-w-0 flex-1 px-9 py-[26px]">{children}</main>
      </div>
    </div>
  );
}
