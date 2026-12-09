"use client";

import Link from "next/link";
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
    <ul className="flex flex-col gap-3.5">
      {items.map((item) => {
        const on = item.href === activeHref;
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={on ? "page" : undefined}
              className={
                on
                  ? "block rounded-lg bg-nav-active px-3 py-2 text-[13px] font-semibold leading-[17px] text-nav-active-ink"
                  : "block rounded-md px-3 py-2 text-[13px] font-semibold leading-[17px] text-nav-ink hover:bg-white/5"
              }
            >
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
