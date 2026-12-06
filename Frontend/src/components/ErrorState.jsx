import { AlertTriangle, RefreshCw } from "lucide-react";

export default function ErrorState({
  title = "Unable to load data",
  message,
  onRetry,
}) {
  return (
    <div className="glass-card flex flex-col items-center justify-center rounded-2xl border-rose-200/80 px-6 py-12 text-center dark:border-rose-900/50">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
        {title}
      </h3>
      {message && (
        <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
          {message}
        </p>
      )}
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn-secondary mt-5">
          <RefreshCw className="h-4 w-4" />
          Try Again
        </button>
      )}
    </div>
  );
}
