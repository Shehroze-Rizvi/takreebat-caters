"use client";

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";

const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
const never = () => () => {};
const MONTH = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/;

/** The first number in "PKR 5.95M" or "3 payments"; dates have none worth counting. */
function parse(text: string) {
  const m = MONTH.test(text) ? null : text.match(/\d[\d,]*(\.\d+)?/);
  if (!m) return null;
  return { value: Number(m[0].replace(/,/g, "")), decimals: m[1] ? m[1].length - 1 : 0, before: text.slice(0, m.index), after: text.slice(m.index! + m[0].length) };
}

/**
 * Shows a figure, counting up to it when the screen opens and moving from the
 * old figure to the new one when it changes. The real text is always what is
 * rendered; only the drawing of it is animated. Not on a full page load, where
 * the figure is already on screen before this code runs.
 */
export function CountUp({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const at = useRef<number | null>(null);
  const hydrating = useSyncExternalStore(never, () => false, () => true);

  useBrowserLayoutEffect(() => {
    const node = ref.current?.firstChild;
    const to = parse(text);
    if (!node || !to) {
      at.current = null;
      return;
    }
    if (hydrating || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      at.current = to.value;
      return;
    }
    const from = at.current ?? 0;
    if (from === to.value) return;
    const draw = (v: number) => {
      at.current = v;
      node.nodeValue = to.before + v.toLocaleString("en-US", { minimumFractionDigits: to.decimals, maximumFractionDigits: to.decimals }) + to.after;
    };
    const began = performance.now();
    let frame = 0;
    const tick = () => {
      const p = Math.min(1, (performance.now() - began) / 900);
      if (p < 1) {
        draw(from + (to.value - from) * (1 - (1 - p) ** 4));
        frame = requestAnimationFrame(tick);
      } else finish();
    };
    const finish = () => {
      cancelAnimationFrame(frame);
      at.current = to.value;
      node.nodeValue = text;
    };
    tick();
    // A browser that is busy or in the background skips frames; never leave a half-counted figure.
    const stop = setTimeout(finish, 1000);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(stop);
    };
  }, [text, hydrating]);

  return <span ref={ref}>{text}</span>;
}
