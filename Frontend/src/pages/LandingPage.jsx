import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Shield,
  Lock,
  KeyRound,
  Share2,
  History,
  FileCheck2,
  ArrowRight,
  Sun,
  Moon,
  CheckCircle2,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { getHealthStatus } from "../api/authApi";

const FEATURES = [
  {
    icon: Lock,
    title: "AES-256-GCM Per-File Encryption",
    description:
      "Every file is encrypted in memory using a unique 12-byte IV, 32-byte salt, and HKDF-SHA256 derived key before touching private storage.",
  },
  {
    icon: FileCheck2,
    title: "Magic-Byte File Verification",
    description:
      "Validates both file extensions and binary signatures for PDF, DOC, DOCX, JPG, JPEG, and PNG documents up to 10 MB.",
  },
  {
    icon: Share2,
    title: "Granular User & Link Sharing",
    description:
      "Grant Viewer (preview-only) or Downloader permissions to registered users, or generate SHA-256 hashed public links.",
  },
  {
    icon: KeyRound,
    title: "Expiring & Password-Protected Links",
    description:
      "Set custom expiration windows, protect links with bcrypt-hashed passwords, and revoke access instantly at any time.",
  },
  {
    icon: History,
    title: "Real-Time Access Auditing",
    description:
      "Track every view and download across owners, recipients, and external link visitors with full timestamped history.",
  },
  {
    icon: Shield,
    title: "Tamper Detection & Zero Exposure",
    description:
      "GCM authentication tags detect file tampering before decryption, while private storage paths and encryption keys remain strictly isolated.",
  },
];

export default function LandingPage() {
  const { isAuthenticated } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [apiOnline, setApiOnline] = useState(null);

  useEffect(() => {
    getHealthStatus()
      .then((res) => setApiOnline(res?.status === "ok"))
      .catch(() => setApiOnline(false));
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#090d16] dark:text-slate-100">
      {/* Decorative gradient backdrop */}
      <div className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[520px] bg-gradient-to-b from-indigo-500/10 via-emerald-500/5 to-transparent dark:from-indigo-500/15 dark:via-emerald-500/5" />

      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl dark:border-slate-800/70 dark:bg-slate-950/75">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-emerald-500 text-white shadow-md shadow-indigo-500/25">
              <Shield className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold tracking-tight">TrustVault</span>
          </Link>

          <div className="flex items-center gap-2.5">
            {apiOnline !== null && (
              <span
                className={`hidden items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium sm:inline-flex ${
                  apiOnline
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/50 dark:bg-emerald-500/10 dark:text-emerald-300"
                    : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800/50 dark:bg-amber-500/10 dark:text-amber-300"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    apiOnline ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                />
                {apiOnline ? "API Online" : "API Offline / Standby"}
              </span>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Toggle theme"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            {isAuthenticated ? (
              <Link to="/dashboard" className="btn-primary">
                Go to Dashboard
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn-secondary">
                  Sign In
                </Link>
                <Link to="/register" className="btn-primary">
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="mx-auto max-w-7xl px-4 pb-16 pt-16 sm:px-6 sm:pt-24">
        <div className="mx-auto max-w-3xl text-center">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1.5 text-xs font-semibold text-indigo-700 dark:border-indigo-800/60 dark:bg-indigo-500/10 dark:text-indigo-300">
            <Lock className="h-3.5 w-3.5" />
            AES-256-GCM + HKDF-SHA256 Zero-Plaintext Storage
          </div>

          <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-5xl lg:text-6xl">
            Store & Share Confidential Documents with{" "}
            <span className="bg-gradient-to-r from-indigo-600 to-emerald-500 bg-clip-text text-transparent">
              Cryptographic Certainty
            </span>
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-400 sm:text-lg">
            TrustVault encrypts every file in memory before it ever touches disk, enforces
            viewer vs. downloader permissions, and protects public sharing links with SHA-256
            hashing, expiration, and optional passwords.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
            <Link
              to={isAuthenticated ? "/dashboard" : "/register"}
              className="btn-primary px-6 py-3 text-base"
            >
              {isAuthenticated ? "Open Your Vault" : "Create Encrypted Vault"}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/login" className="btn-secondary px-6 py-3 text-base">
              Sign In to Workspace
            </Link>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-6 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              No Plaintext on Disk
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              Per-Document HKDF Keys
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              Full Access Audit Trail
            </span>
          </div>
        </div>

        {/* Feature Grid */}
        <div className="mt-20 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, description }) => (
            <div
              key={title}
              className="glass-card group rounded-2xl p-6 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg"
            >
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 transition group-hover:bg-indigo-600 group-hover:text-white dark:bg-indigo-500/10 dark:text-indigo-400">
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {description}
              </p>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-slate-200/80 py-8 text-center text-xs text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
        TrustVault Encrypted Document Sharing Platform — Built with Express, MongoDB Atlas & React
      </footer>
    </div>
  );
}
