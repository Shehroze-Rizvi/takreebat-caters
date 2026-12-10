"use client";

import type { ReactNode } from "react";

/**
 * The dark login panel. It reports where the mouse is (−1 to 1 from the middle)
 * as --mx and --my; the styles use them to shift the drawing's layers a little.
 */
export function Hero({ className, children }: { className: string; children: ReactNode }) {
  return (
    <aside
      className={className}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse") return;
        const box = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty("--mx", String((2 * (e.clientX - box.left)) / box.width - 1));
        e.currentTarget.style.setProperty("--my", String((2 * (e.clientY - box.top)) / box.height - 1));
      }}
      onPointerLeave={(e) => {
        e.currentTarget.style.setProperty("--mx", "0");
        e.currentTarget.style.setProperty("--my", "0");
      }}
    >
      {children}
    </aside>
  );
}
