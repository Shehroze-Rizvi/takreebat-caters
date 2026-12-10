"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { cx } from "./ui";

let lastPath: string | null = null;

/**
 * The stack of cards on a screen. The cards settle in when the person arrives
 * from another screen; filtering, opening a dialog or saving does not replay it.
 */
export function Enter({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [arriving] = useState(() => typeof window === "undefined" || lastPath !== path);
  useEffect(() => {
    lastPath = path;
  }, [path]);
  return <div className={cx("flex flex-col gap-4", arriving && "enter")}>{children}</div>;
}
