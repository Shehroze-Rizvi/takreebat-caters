import type { CSSProperties } from "react";

// The Takreebat mark: a jaali rosette, circles interlaced like Mughal stone
// screens inside the scalloped rim of a serving plate. Drawn on a 120 x 120 grid.
// The browser-tab cut is app/icon.svg; files for print and slides are in docs/brand.

const polar = (r: number, degrees: number) => {
  const a = (degrees * Math.PI) / 180;
  return { x: (60 + r * Math.cos(a)).toFixed(2), y: (60 + r * Math.sin(a)).toFixed(2) };
};
const ring = (n: number, r: number, start = 0) => Array.from({ length: n }, (_, i) => polar(r, start + (360 / n) * i));

/** Plate rim: n round lobes between points on a circle of radius r. */
function rim(n: number, r: number) {
  const points = ring(n, r, -90);
  const lobe = (r * Math.sin(Math.PI / n)).toFixed(2);
  return `M${points[0].x} ${points[0].y}${[...points.slice(1), points[0]].map((p) => `A${lobe} ${lobe} 0 0 1 ${p.x} ${p.y}`).join("")}Z`;
}

/** Four-point star in the centre, r from middle to tip. */
function star(r: number, waist = 0.11) {
  const w = r * waist;
  return `M60 ${60 - r}Q${60 + w} ${60 - w} ${60 + r} 60Q${60 + w} ${60 + w} 60 ${60 + r}Q${60 - w} ${60 + w} ${60 - r} 60Q${60 - w} ${60 - w} 60 ${60 - r}Z`;
}

function Lattice({ n, distance, r, width }: { n: number; distance: number; r: number; width: number }) {
  return (
    <g className="lattice" fill="none" stroke="currentColor" strokeWidth={width}>
      {ring(n, distance).map((c, i) => (
        <circle key={i} cx={c.x} cy={c.y} r={r} pathLength={1} style={{ "--i": i } as CSSProperties} />
      ))}
    </g>
  );
}

/** Header cut: fewer, stronger lines, so it stays crisp at about 40 px. */
export function LogoMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" className={`logo shrink-0 ${className}`}>
      <Lattice n={10} distance={22.5} r={17.5} width={2.1} />
      <path className="rim" pathLength={1} d={rim(12, 48)} fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinejoin="round" />
      <path className="heart" d={star(10, 0.2)} fill="var(--logo-accent, #b9785e)" />
    </svg>
  );
}

/** Full-detail cut, for 90 px and up. */
export function Rosette({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" className={`logo ${className}`}>
      <Lattice n={16} distance={25.5} r={17.5} width={0.75} />
      <circle className="rim" pathLength={1} cx="60" cy="60" r="45.6" fill="none" stroke="currentColor" strokeWidth="0.75" />
      <path className="rim" pathLength={1} d={rim(16, 49.5)} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <g className="heart" fill="var(--logo-accent, #b9785e)">
        {ring(16, 50.6, 11.25).map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="0.95" />)}
        <path d={star(7.4)} />
      </g>
    </svg>
  );
}
