import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  User,
  Mail,
  Shield,
  Sun,
  Moon,
  LogOut,
  CheckCircle2,
  Server,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useToast } from "../context/ToastContext";
import { getHealthStatus } from "../api/authApi";
import { formatDate } from "../utils/formatters";

export default function SettingsPage() {
  const { user, logout, refreshUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const [health, setHealth] = useState(null);

  useEffect(() => {
    refreshUser();
    getHealthStatus()
      .then(setHealth)
      .catch(() => setHealth({ status: "unreachable", database: "unknown" }));
  }, [refreshUser]);

  const handleLogout = async () => {
    const { serverRevoked } = await logout();
    toast.info(
      serverRevoked
        ? "Session revoked and signed out."
        : "Signed out locally, but the server could not confirm session revocation."
    );
    navigate("/login", { replace: true });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Profile & Account Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Review your TrustVault identity, appearance preferences, and session security.
        </p>
      </div>

      {/* Account Card */}
      <div className="glass-card rounded-2xl p-6">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Account Information
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl bg-slate-100/70 p-4 dark:bg-slate-800/60">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <User className="h-3.5 w-3.5" />
              Full Name
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
              {user?.fullName || "—"}
            </p>
          </div>

          <div className="rounded-xl bg-slate-100/70 p-4 dark:bg-slate-800/60">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <Mail className="h-3.5 w-3.5" />
              Email Address
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
              {user?.email || "—"}
            </p>
          </div>

          <div className="rounded-xl bg-slate-100/70 p-4 dark:bg-slate-800/60">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <Shield className="h-3.5 w-3.5" />
              Account Role
            </div>
            <p className="mt-1 text-sm font-semibold capitalize text-indigo-600 dark:text-indigo-400">
              {user?.role || "user"}
            </p>
          </div>

          <div className="rounded-xl bg-slate-100/70 p-4 dark:bg-slate-800/60">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Member Since
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
              {formatDate(user?.createdAt)}
            </p>
          </div>
        </div>
      </div>

      {/* Appearance */}
      <div className="glass-card rounded-2xl p-6">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Appearance
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Switch between crisp light mode and obsidian dark mode.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setTheme("light")}
            className={`flex items-center justify-center gap-2 rounded-xl border p-3.5 text-sm font-semibold transition ${
              theme === "light"
                ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300"
                : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            <Sun className="h-4 w-4" />
            Light Mode
          </button>
          <button
            type="button"
            onClick={() => setTheme("dark")}
            className={`flex items-center justify-center gap-2 rounded-xl border p-3.5 text-sm font-semibold transition ${
              theme === "dark"
                ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300"
                : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            <Moon className="h-4 w-4" />
            Dark Mode
          </button>
        </div>
      </div>

      {/* Backend Connectivity & Session */}
      <div className="glass-card flex flex-col justify-between gap-4 rounded-2xl p-6 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400">
            <Server className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Vault Backend Status
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              API: <strong className="capitalize">{health?.status || "checking..."}</strong> •
              Database: <strong className="capitalize">{health?.database || "..."}</strong>
            </p>
          </div>
        </div>

        <button type="button" onClick={handleLogout} className="btn-danger shrink-0">
          <LogOut className="h-4 w-4" />
          Revoke Session & Logout
        </button>
      </div>
    </div>
  );
}
