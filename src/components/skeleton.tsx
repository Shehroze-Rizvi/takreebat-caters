/** Placeholder with the shape of a typical screen: heading, three figures, a table. */
export function PageSkeleton() {
  return (
    <div className="skeleton" role="status">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true">
        <div className="mb-[22px] flex flex-col gap-3">
          <div className="bone h-3 w-24" />
          <div className="bone h-10 w-64 max-w-full" />
          <div className="bone h-4 w-80 max-w-full" />
        </div>
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 md:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-[18px]">
                <div className="bone h-3 w-28" />
                <div className="bone h-7 w-32" />
                <div className="bone h-3 w-40 max-w-full" />
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-[18px]">
            <div className="bone h-5 w-40" />
            <div className="bone h-9 w-full" />
            {[0, 1, 2, 3].map((i) => <div key={i} className="bone h-5 w-full" />)}
          </div>
        </div>
      </div>
    </div>
  );
}
