export function SkeletonCard({ count = 4 }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="glass-card animate-pulse rounded-2xl p-5"
        >
          <div className="flex items-center justify-between">
            <div className="h-4 w-24 rounded-md bg-slate-200 dark:bg-slate-800" />
            <div className="h-10 w-10 rounded-xl bg-slate-200 dark:bg-slate-800" />
          </div>
          <div className="mt-4 h-8 w-16 rounded-md bg-slate-200 dark:bg-slate-800" />
          <div className="mt-2 h-3 w-32 rounded-md bg-slate-100 dark:bg-slate-800/70" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 5 }) {
  return (
    <div className="glass-card overflow-hidden rounded-2xl">
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="flex animate-pulse items-center gap-4 px-5 py-4">
            <div className="h-10 w-10 shrink-0 rounded-xl bg-slate-200 dark:bg-slate-800" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-48 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3 w-28 rounded bg-slate-100 dark:bg-slate-800/70" />
            </div>
            <div className="hidden h-7 w-20 rounded-full bg-slate-200 dark:bg-slate-800 sm:block" />
            <div className="h-8 w-24 rounded-lg bg-slate-200 dark:bg-slate-800" />
          </div>
        ))}
      </div>
    </div>
  );
}
