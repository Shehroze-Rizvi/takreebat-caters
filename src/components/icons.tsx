import type { SVGProps } from "react";

// Small line icons drawn on a 16 px grid. Decorative: the text beside them carries the meaning.
function Icon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0" {...props} />
  );
}

export const CheckIcon = () => <Icon><path className="draw" pathLength={1} d="m3.5 8.5 3 3 6-7" /></Icon>;
export const ChevronDown = () => <Icon><path d="m4 6 4 4 4-4" /></Icon>;
export const ChevronLeft = () => <Icon><path d="M10 4 6 8l4 4" /></Icon>;
export const ChevronRight = () => <Icon><path d="m6 4 4 4-4 4" /></Icon>;
export const CloseIcon = () => <Icon><path d="m4 4 8 8M12 4l-8 8" /></Icon>;
export const AlertIcon = () => <Icon><circle cx="8" cy="8" r="6.25" /><path d="M8 4.9v3.6M8 11v.1" /></Icon>;

export const Spinner = () => (
  <Icon className="shrink-0 animate-spin"><path d="M14 8a6 6 0 1 1-6-6" /></Icon>
);

/** Radio dot or tick box used by the choice buttons. */
export function Mark({ on, shape = "dot" }: { on: boolean; shape?: "dot" | "tick" }) {
  if (on && shape === "tick") return <CheckIcon />;
  return (
    <Icon strokeWidth={1.5}>
      <circle cx="8" cy="8" r="5.5" />
      {on && <circle className="pop" cx="8" cy="8" r="2.75" fill="currentColor" stroke="none" />}
    </Icon>
  );
}
