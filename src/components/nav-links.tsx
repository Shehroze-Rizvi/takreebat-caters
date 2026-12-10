"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string; match?: string[] };

/** Sidebar links; the current section gets the highlighted pill. */
export function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const activeHref = [...items]
    .flatMap((i) => [i.href, ...(i.match ?? [])].map((p) => ({ i, p })))
    .filter(({ p }) => path === p || path.startsWith(p + "/"))
    .sort((a, b) => b.p.length - a.p.length)[0]?.i.href;
  return (
    <ul className="flex gap-1.5 lg:flex-col lg:gap-3.5">
      {items.map((item) => {
        const on = item.href === activeHref;
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={on ? "page" : undefined}
              className={
                on
                  ? "flex items-center justify-between gap-2 whitespace-nowrap rounded-lg bg-nav-active px-3 py-2 text-[13px] font-semibold leading-[17px] text-nav-active-ink"
                  : "flex items-center justify-between gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-[13px] font-semibold leading-[17px] text-nav-ink transition-colors duration-150 hover:bg-white/8 hover:text-nav-active-ink"
              }
            >
              {item.label}
              <Pending />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Small dot while the next screen is on its way; always takes the same space. */
function Pending() {
  const { pending } = useLinkStatus();
  return <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full bg-accent transition-opacity duration-150 ${pending ? "animate-pulse opacity-100 delay-150" : "opacity-0"}`} />;
}
