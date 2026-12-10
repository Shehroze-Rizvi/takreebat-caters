"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

let lastPath: string | null = null;

/** True when the person has just come from another screen, not when this one is filtered or saved. */
function useArriving() {
  const path = usePathname();
  const [arriving] = useState(() => typeof window === "undefined" || lastPath !== path);
  useEffect(() => {
    lastPath = path;
  }, [path]);
  return arriving;
}

const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The stack of cards on a screen. Cards in view settle in one after another;
 * cards further down wait until they are scrolled to.
 */
export function Enter({ children }: { children: ReactNode }) {
  const arriving = useArriving();
  const root = useRef<HTMLDivElement>(null);

  useBrowserLayoutEffect(() => {
    if (!arriving || !root.current) return;
    const below = [...root.current.children].filter((el) => el.getBoundingClientRect().top > window.innerHeight);
    const seen = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        target.removeAttribute("data-wait");
        target.setAttribute("data-seen", "");
        seen.unobserve(target);
      }
    });
    for (const el of below) {
      el.setAttribute("data-wait", "");
      seen.observe(el);
    }
    return () => seen.disconnect();
  }, [arriving]);

  return <div ref={root} className={`flex flex-col gap-4${arriving ? " enter" : ""}`}>{children}</div>;
}

/** Lines of a page heading, rising one after another on arrival. */
export function EnterHeading({ className, children }: { className: string; children: ReactNode }) {
  return <header className={`${className}${useArriving() ? " enter" : ""}`}>{children}</header>;
}
