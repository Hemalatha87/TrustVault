import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

function remainingTime(expiresAt) {
  if (!expiresAt) return null;
  return Math.max(0, new Date(expiresAt).getTime() - Date.now());
}

export function isAccessExpired(expiresAt) {
  return Boolean(expiresAt && remainingTime(expiresAt) === 0);
}

export default function AccessCountdown({ expiresAt, onExpire }) {
  const [remaining, setRemaining] = useState(() => remainingTime(expiresAt));

  useEffect(() => {
    if (!expiresAt) return undefined;
    let expiredNotified = false;
    const update = () => {
      const next = remainingTime(expiresAt);
      setRemaining(next);
      if (next === 0 && !expiredNotified) {
        expiredNotified = true;
        onExpire?.();
      }
    };
    update();
    const intervalId = window.setInterval(update, 1000);
    return () => window.clearInterval(intervalId);
  }, [expiresAt, onExpire]);

  if (!expiresAt || remaining === null) return null;
  const seconds = Math.ceil(remaining / 1000);
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  const countdown = days
    ? `${days}d ${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m`
    : `${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m ${String(remainder).padStart(2, "0")}s`;

  return (
    <span
      role="timer"
      aria-live="off"
      className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 font-semibold text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
    >
      <Clock className="h-3.5 w-3.5" />
      {remaining === 0 ? "Access expired" : `Access ends in ${countdown}`}
    </span>
  );
}
