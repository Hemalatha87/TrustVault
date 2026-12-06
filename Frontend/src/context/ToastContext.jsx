import { createContext, useCallback, useContext, useState } from "react";
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from "lucide-react";

const ToastContext = createContext(null);

const VARIANT_STYLES = {
  success: {
    container: "border-emerald-200 bg-white/95 text-slate-900 dark:border-emerald-800/70 dark:bg-slate-900/95 dark:text-slate-100",
    icon: "text-emerald-500",
    Icon: CheckCircle2,
  },
  error: {
    container: "border-rose-200 bg-white/95 text-slate-900 dark:border-rose-800/70 dark:bg-slate-900/95 dark:text-slate-100",
    icon: "text-rose-500",
    Icon: AlertCircle,
  },
  warning: {
    container: "border-amber-200 bg-white/95 text-slate-900 dark:border-amber-800/70 dark:bg-slate-900/95 dark:text-slate-100",
    icon: "text-amber-500",
    Icon: AlertTriangle,
  },
  info: {
    container: "border-indigo-200 bg-white/95 text-slate-900 dark:border-indigo-800/70 dark:bg-slate-900/95 dark:text-slate-100",
    icon: "text-indigo-500",
    Icon: Info,
  },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (message, variant = "info", duration = 4000) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, message, variant }]);
      if (duration > 0) {
        setTimeout(() => removeToast(id), duration);
      }
      return id;
    },
    [removeToast]
  );

  const toast = {
    success: (msg) => addToast(msg, "success"),
    error: (msg) => addToast(msg, "error", 5500),
    warning: (msg) => addToast(msg, "warning"),
    info: (msg) => addToast(msg, "info"),
  };

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0">
        {toasts.map(({ id, message, variant }) => {
          const style = VARIANT_STYLES[variant] || VARIANT_STYLES.info;
          const IconComponent = style.Icon;
          return (
            <div
              key={id}
              className={`animate-slide-up flex items-start gap-3 rounded-2xl border p-3.5 shadow-xl backdrop-blur-xl ${style.container}`}
            >
              <IconComponent className={`mt-0.5 h-5 w-5 shrink-0 ${style.icon}`} />
              <p className="flex-1 text-sm font-medium leading-snug">{message}</p>
              <button
                type="button"
                onClick={() => removeToast(id)}
                className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}
