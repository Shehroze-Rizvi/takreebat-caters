import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { CountUp } from "./count-up";
import { EnterHeading } from "./enter";
import { ChevronDown } from "./icons";

// Building blocks matching the Figma designs (cards, chips, buttons, fields,
// tables, notes). Colours come from the theme in globals.css.

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function PageHeading({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle?: ReactNode }) {
  return (
    <EnterHeading className="mb-[22px] flex flex-col gap-[5px]">
      <p className="eyebrow text-primary">{eyebrow}</p>
      <h1 className="font-display text-[32px] font-bold leading-[40px] tracking-[-0.8px] text-balance sm:text-[40px] sm:leading-[48px]">{title}</h1>
      {subtitle && <p className="text-[15px] leading-5 text-muted">{subtitle}</p>}
    </EnterHeading>
  );
}

export function Card({ title, right, children, className, id }: { title?: ReactNode; right?: ReactNode; children?: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cx("card flex min-w-0 scroll-mt-20 flex-col gap-2.5 rounded-xl border border-line bg-surface p-[18px]", className)}>
      {(title || right) && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          {title && <h2 className="text-lg font-semibold leading-6">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

const CHIP_KINDS = {
  neutral: "bg-[#eee8e3] text-[#625051]",
  prep: "bg-[#ecdde8] text-[#653f61]",
  green: "bg-[#dce8db] text-[#345141]",
  amber: "bg-[#f3e4cb] text-[#674620]",
  mulberry: "bg-[#eeddd6] text-primary",
  red: "bg-danger-soft text-danger",
} as const;
export type ChipKind = keyof typeof CHIP_KINDS;

const STATUS_KIND: Record<string, ChipKind> = {
  Requested: "amber",
  Confirmed: "green",
  Completed: "neutral",
  Cancelled: "red",
  Sent: "mulberry",
  Submitted: "amber",
  Approved: "green",
  Discarded: "red",
  "Not Started": "neutral",
  "In Preparation": "prep",
  Served: "green",
  Private: "mulberry",
  Public: "mulberry",
  "Catering Only": "mulberry",
};

export function Chip({ children, kind }: { children: ReactNode; kind?: ChipKind }) {
  const k = kind ?? (typeof children === "string" ? STATUS_KIND[children] : undefined) ?? "neutral";
  return (
    <span key={typeof children === "string" ? children : undefined} className={cx("chip inline-flex w-fit items-center whitespace-nowrap rounded-xl px-2 py-1 text-xs font-semibold leading-4", CHIP_KINDS[k])}>
      {children}
    </span>
  );
}

const BUTTONS = {
  primary: "rounded-lg bg-primary text-on-primary shadow-[0_1px_2px_rgb(71_38_43/0.25)] hover:bg-[#5a2e38]",
  secondary: "rounded-md bg-soft text-ink hover:bg-[#e8dcd3]",
  ghost: "rounded-md bg-soft text-primary hover:bg-[#e8dcd3]",
  danger: "rounded-md bg-danger-soft text-danger hover:bg-[#eed0ca]",
  dangerSolid: "rounded-lg bg-danger text-on-primary hover:bg-[#6d2f34]",
  quiet: "rounded-md text-primary hover:bg-soft",
};
export type ButtonKind = keyof typeof BUTTONS;

export function buttonClass(kind: ButtonKind = "primary", extra?: string) {
  return cx(
    "btn inline-flex items-center justify-center gap-2 whitespace-nowrap px-3 py-2 text-[13px] font-semibold leading-[17px]",
    BUTTONS[kind],
    extra,
  );
}

export function Button({ kind = "primary", className, ...props }: ComponentProps<"button"> & { kind?: ButtonKind }) {
  return <button className={buttonClass(kind, className)} {...props} />;
}

export function ButtonLink({ kind = "primary", className, ...props }: ComponentProps<typeof Link> & { kind?: ButtonKind }) {
  return <Link className={buttonClass(kind, className)} {...props} />;
}

export const inputClass =
  "field w-full rounded-[9px] border border-field bg-surface px-2.5 py-2 text-[13px] leading-[17px] text-ink placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx("flex min-w-0 flex-1 flex-col gap-1", className)}>
      <span className="text-xs font-semibold leading-4">{label}</span>
      {children}
      {hint && <span className="text-xs leading-4 text-muted">{hint}</span>}
    </label>
  );
}

/** Fields side by side, stacked on narrow screens. */
export const fieldRow = "flex flex-col gap-3 md:flex-row";

export function Input(props: ComponentProps<"input">) {
  return <input {...props} className={cx(inputClass, props.className)} />;
}

export function Select(props: ComponentProps<"select">) {
  return <select {...props} className={cx(inputClass, "appearance-auto", props.className)} />;
}

export function Textarea(props: ComponentProps<"textarea">) {
  return <textarea {...props} className={cx(inputClass, "min-h-20", props.className)} />;
}

export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "error" | "success" }) {
  const t = {
    info: "bg-note text-muted",
    error: "bg-danger-soft font-semibold text-danger",
    success: "bg-[#dce8db] font-semibold text-[#345141]",
  }[tone];
  return <div className={cx("rounded-md px-3 py-[9px] text-xs leading-4", t)}>{children}</div>;
}

function Figure({ value }: { value: ReactNode }) {
  return typeof value === "string" || typeof value === "number" ? <CountUp text={typeof value === "number" ? value.toLocaleString("en-US") : value} /> : value;
}

export function Kpi({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="card kpi flex min-w-0 flex-1 flex-col gap-1.5 rounded-xl border border-line bg-surface p-[18px]">
      <p className="eyebrow text-primary">{label}</p>
      <p className="num font-display text-[25px] font-bold leading-[33px]"><Figure value={value} /></p>
      {sub && <p className="text-[13px] leading-[17px] text-muted">{sub}</p>}
    </div>
  );
}

export function Fact({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col gap-1 rounded-lg bg-tint px-3.5 py-3">
      <p className="eyebrow text-primary">{label}</p>
      <p className="num font-display text-[22px] font-bold leading-7"><Figure value={value} /></p>
      {sub && <p className="text-xs leading-4 text-muted">{sub}</p>}
    </div>
  );
}

/** Table styled like the designs: soft heading bar, zebra rows. */
export function Table({ head, children, empty, minWidth = 680 }: { head: ReactNode[]; children: ReactNode; empty?: string; minWidth?: number }) {
  const hasRows = Array.isArray(children) ? children.flat().filter(Boolean).length > 0 : Boolean(children);
  return (
    <div className="overflow-x-auto">
      <table className="num w-full border-separate border-spacing-y-0 text-left text-[13px] leading-[17px]" style={{ minWidth: hasRows ? minWidth : undefined }}>
        <thead>
          <tr className="bg-soft">
            {head.map((h, i) => (
              <th key={i} className={cx("px-2.5 py-[9px] font-semibold text-muted", i === 0 && "rounded-l", i === head.length - 1 && "rounded-r")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="rows [&>tr>td:first-child]:rounded-l [&>tr>td:last-child]:rounded-r">
          {hasRows ? children : (
            <tr data-empty="">
              <td colSpan={head.length} className="px-2.5 py-6 text-center text-muted">
                {empty ?? "Nothing to show."}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Td({ children, className, ...rest }: ComponentProps<"td">) {
  return (
    <td className={cx("px-2.5 py-[9px] align-middle", className)} {...rest}>
      {children}
    </td>
  );
}

export function Sub({ children }: { children: ReactNode }) {
  return <span className="block text-xs leading-4 text-muted">{children}</span>;
}

/** Rating 1–5 shown as small squares (filled up to the value). */
export function RatingBoxes({ value }: { value: number | null }) {
  return (
    <span className="inline-flex gap-1" aria-label={value ? `${value} out of 5` : "Not rated"}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          style={value && i <= value ? { animationDelay: `${i * 60}ms` } : undefined}
          className={cx(
            "flex h-[26px] w-[26px] items-center justify-center rounded text-xs font-semibold",
            value && i <= value ? "pop bg-primary text-on-primary" : "bg-[#f8f0e9] text-muted",
          )}
        >
          {i}
        </span>
      ))}
    </span>
  );
}

/** Secondary action that opens in place, e.g. "Change menu". */
export function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="disclosure w-full">
      <summary className={buttonClass("secondary")}>{label}<ChevronDown /></summary>
      <div className="pt-3">{children}</div>
    </details>
  );
}
