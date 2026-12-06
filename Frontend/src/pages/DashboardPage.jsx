import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  FolderLock,
  ShieldCheck,
  Share2,
  Users,
  UploadCloud,
  Link2,
  Eye,
  Download,
  ArrowUpRight,
  HardDrive,
} from "lucide-react";
import { listDocuments, getDocumentHistory } from "../api/documentsApi";
import { getSentShares, getReceivedShares } from "../api/sharesApi";
import {
  extractApiError,
  formatBytes,
  formatRelativeTime,
  getFileCategory,
} from "../utils/formatters";
import { SkeletonCard, SkeletonTable } from "../components/LoadingSkeleton";
import ErrorState from "../components/ErrorState";
import EmptyState from "../components/EmptyState";
import { FileTypeIcon, FileExtensionBadge } from "../components/FileBadge";

export default function DashboardPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [documents, setDocuments] = useState([]);
  const [sentShares, setSentShares] = useState([]);
  const [receivedShares, setReceivedShares] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [docsRes, sentRes, recRes] = await Promise.all([
        listDocuments(),
        getSentShares(),
        getReceivedShares(),
      ]);

      const docs = docsRes.documents || [];
      setDocuments(docs);
      setSentShares(sentRes.shares || []);
      setReceivedShares(recRes.shares || []);

      // Fetch real access history across the 3 most recent owned documents
      const topDocs = docs.slice(0, 3);
      if (topDocs.length > 0) {
        const histResponses = await Promise.allSettled(
          topDocs.map((d) => getDocumentHistory(d.id))
        );
        const merged = [];
        histResponses.forEach((res, idx) => {
          if (res.status === "fulfilled" && Array.isArray(res.value?.history)) {
            res.value.history.forEach((entry) => {
              merged.push({
                ...entry,
                documentName: topDocs[idx].originalName,
              });
            });
          }
        });
        merged.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        setRecentActivity(merged.slice(0, 6));
      } else {
        setRecentActivity([]);
      }
    } catch (err) {
      setError(await extractApiError(err, "Failed to load dashboard metrics."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const totalStorage = documents.reduce((sum, d) => sum + (d.fileSize || 0), 0);
  const activeSentShares = sentShares.filter(
    (s) => !s.isRevoked && (!s.expiresAt || new Date(s.expiresAt) > new Date())
  );

  // Compute real file type breakdown
  const typeCounts = documents.reduce(
    (acc, doc) => {
      const cat = getFileCategory(doc.mimeType, doc.originalName);
      acc[cat] = (acc[cat] || 0) + 1;
      return acc;
    },
    { pdf: 0, word: 0, image: 0 }
  );

  const maxTypeCount = Math.max(1, typeCounts.pdf, typeCounts.word, typeCounts.image);

  const stats = [
    {
      label: "Total Documents",
      value: documents.length,
      sub: `${formatBytes(totalStorage)} encrypted`,
      icon: FolderLock,
      color: "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400",
    },
    {
      label: "Encrypted Documents",
      value: documents.length,
      sub: "100% AES-256-GCM",
      icon: ShieldCheck,
      color: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400",
    },
    {
      label: "Active Shares Sent",
      value: activeSentShares.length,
      sub: `${sentShares.length} total created`,
      icon: Share2,
      color: "bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-400",
    },
    {
      label: "Shared With Me",
      value: receivedShares.length,
      sub: "Active incoming access",
      icon: Users,
      color: "bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Vault Overview
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Monitor encrypted storage, active shares, and recent document activity.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link to="/share-link" className="btn-secondary">
            <Link2 className="h-4 w-4" />
            Create Share Link
          </Link>
          <Link to="/upload" className="btn-primary">
            <UploadCloud className="h-4 w-4" />
            Upload Document
          </Link>
        </div>
      </div>

      {loading ? (
        <>
          <SkeletonCard count={4} />
          <SkeletonTable rows={4} />
        </>
      ) : error ? (
        <ErrorState message={error} onRetry={loadDashboard} />
      ) : (
        <>
          {/* Stat Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {stats.map(({ label, value, sub, icon: Icon, color }) => (
              <div
                key={label}
                className="glass-card rounded-2xl p-5 transition hover:shadow-md"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
                    {label}
                  </span>
                  <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${color}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                </div>
                <p className="mt-3 text-3xl font-bold text-slate-900 dark:text-white">
                  {value}
                </p>
                <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  {sub}
                </p>
              </div>
            ))}
          </div>

          {/* Analytics Row */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Document Type Distribution Chart */}
            <div className="glass-card rounded-2xl p-6 lg:col-span-2">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Encrypted Document Breakdown
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Distribution across supported encrypted formats
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <HardDrive className="h-3.5 w-3.5" />
                  {formatBytes(totalStorage)}
                </span>
              </div>

              <div className="mt-6 space-y-4">
                {[
                  {
                    label: "PDF Documents",
                    count: typeCounts.pdf,
                    bar: "bg-rose-500",
                  },
                  {
                    label: "Word Documents (DOC / DOCX)",
                    count: typeCounts.word,
                    bar: "bg-blue-500",
                  },
                  {
                    label: "Images (PNG / JPG)",
                    count: typeCounts.image,
                    bar: "bg-emerald-500",
                  },
                ].map((item) => (
                  <div key={item.label}>
                    <div className="mb-1.5 flex items-center justify-between text-xs font-medium">
                      <span className="text-slate-700 dark:text-slate-300">
                        {item.label}
                      </span>
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        {item.count} files
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${item.bar}`}
                        style={{
                          width: `${
                            documents.length === 0
                              ? 0
                              : Math.max(6, Math.round((item.count / maxTypeCount) * 100))
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Sharing Posture Card */}
            <div className="glass-card flex flex-col justify-between rounded-2xl p-6">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Sharing Breakdown
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  User-to-user shares vs. secure public links
                </p>

                <div className="mt-6 space-y-3">
                  <div className="flex items-center justify-between rounded-xl bg-slate-100/80 p-3 dark:bg-slate-800/60">
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      Recipient Shares
                    </span>
                    <span className="font-mono text-sm font-bold text-indigo-600 dark:text-indigo-400">
                      {sentShares.filter((s) => Boolean(s.recipient)).length}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-slate-100/80 p-3 dark:bg-slate-800/60">
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      Public Share Links
                    </span>
                    <span className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">
                      {sentShares.filter((s) => !s.recipient).length}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-slate-100/80 p-3 dark:bg-slate-800/60">
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      Revoked Shares
                    </span>
                    <span className="font-mono text-sm font-bold text-rose-600 dark:text-rose-400">
                      {sentShares.filter((s) => s.isRevoked).length}
                    </span>
                  </div>
                </div>
              </div>

              <Link
                to="/shared-by-me"
                className="mt-5 inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
              >
                Manage All Shares
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          {/* Bottom Grid: Recent Documents + Recent Activity */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="glass-card rounded-2xl p-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Recent Documents
                </h2>
                <Link
                  to="/documents"
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
                >
                  View all
                </Link>
              </div>

              {documents.length === 0 ? (
                <EmptyState
                  icon={FolderLock}
                  title="Your vault is empty"
                  description="Upload your first PDF, Word document, or image to encrypt it with AES-256-GCM."
                  action={
                    <Link to="/upload" className="btn-primary">
                      Upload Document
                    </Link>
                  }
                />
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {documents.slice(0, 5).map((doc) => (
                    <Link
                      key={doc.id}
                      to={`/documents/${doc.id}/preview`}
                      className="flex items-center justify-between gap-3 py-3 transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40 rounded-xl px-2 -mx-2"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <FileTypeIcon mimeType={doc.mimeType} fileName={doc.originalName} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {doc.originalName}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {formatBytes(doc.fileSize)} • {formatRelativeTime(doc.createdAt)}
                          </p>
                        </div>
                      </div>
                      <FileExtensionBadge mimeType={doc.mimeType} fileName={doc.originalName} />
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div className="glass-card rounded-2xl p-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Recent Access Activity
                </h2>
                <Link
                  to="/history"
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
                >
                  Full audit log
                </Link>
              </div>

              {recentActivity.length === 0 ? (
                <EmptyState
                  icon={Eye}
                  title="No recent access events"
                  description="Views and downloads on your documents will appear here in real time."
                />
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recentActivity.map((event) => (
                    <div
                      key={event.id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                            event.action === "download"
                              ? "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400"
                              : "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400"
                          }`}
                        >
                          {event.action === "download" ? (
                            <Download className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {event.documentName}
                          </p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {event.user?.email || "Anonymous Link Visitor"} •{" "}
                            <span className="capitalize">{event.action}</span>
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-xs text-slate-400">
                        {formatRelativeTime(event.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
