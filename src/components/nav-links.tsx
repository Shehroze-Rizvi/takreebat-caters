"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export type NavItem = { href: string; label: string; match?: string[] };

/** Sidebar links. The highlight slides from the old section to the new one. */
export function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const activeHref = [...items]
    .flatMap((i) => [i.href, ...(i.match ?? [])].map((p) => ({ i, p })))
    .filter(({ p }) => path === p || path.startsWith(p + "/"))
    .sort((a, b) => b.p.length - a.p.length)[0]?.i.href;
  const list = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const box = list.current;
    const mark = pill.current;
    if (!box || !mark) return;
    const place = () => {
      const link = box.querySelector<HTMLElement>("a[aria-current]");
      mark.style.opacity = link ? "1" : "0";
      if (!link) return;
      mark.style.width = `${link.offsetWidth}px`;
      mark.style.height = `${link.offsetHeight}px`;
      mark.style.transform = `translate(${link.offsetLeft}px, ${link.offsetTop}px)`;
      box.setAttribute("data-pill", ""); // from here on the pill, not the link, is coloured
      const bar = box.parentElement; // on small screens the bar scrolls sideways
      if (bar && bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: link.offsetLeft - 24 });
    };
    place();
    const resized = new ResizeObserver(place);
    resized.observe(box);
    return () => resized.disconnect();
  }, [activeHref]);

  return (
    <div ref={list} className="nav-links relative">
      <span ref={pill} aria-hidden="true" className="nav-pill absolute left-0 top-0 rounded-lg bg-nav-active opacity-0" />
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
                    ? "relative flex items-center justify-between gap-2 whitespace-nowrap rounded-lg bg-nav-active px-3 py-2 text-[13px] font-semibold leading-[17px] text-nav-active-ink"
                    : "relative flex items-center justify-between gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-[13px] font-semibold leading-[17px] text-nav-ink transition-colors duration-150 hover:bg-white/8 hover:text-nav-active-ink"
                }
              >
                {item.label}
                <Pending />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Small dot while the next screen is on its way; always takes the same space. */
function Pending() {
  const { pending } = useLinkStatus();
  return <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full bg-accent transition-opacity duration-150 ${pending ? "animate-pulse opacity-100 delay-150" : "opacity-0"}`} />;
}
