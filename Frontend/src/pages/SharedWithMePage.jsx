import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Users, Eye, Download, Lock, Clock } from "lucide-react";
import { getReceivedShares } from "../api/sharesApi";
import { downloadDocumentBlob } from "../api/documentsApi";
import {
  extractApiError,
  formatBytes,
  formatDate,
  triggerBlobDownload,
} from "../utils/formatters";
import { useToast } from "../context/ToastContext";
import { SkeletonTable } from "../components/LoadingSkeleton";
import EmptyState from "../components/EmptyState";
import ErrorState from "../components/ErrorState";
import { FileTypeIcon, FileExtensionBadge } from "../components/FileBadge";

export default function SharedWithMePage() {
  const [shares, setShares] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloadingId, setDownloadingId] = useState(null);
  const toast = useToast();

  const loadShares = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getReceivedShares();
      setShares(data.shares || []);
    } catch (err) {
      setError(await extractApiError(err, "Failed to load shared documents."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadShares();
  }, [loadShares]);

  const handleDownload = async (doc) => {
    setDownloadingId(doc.id);
    try {
      const { blob, filename } = await downloadDocumentBlob(doc.id, doc.originalName);
      triggerBlobDownload(blob, filename);
      toast.success(`Downloaded "${doc.originalName}".`);
    } catch (err) {
      toast.error(await extractApiError(err, "Download not permitted or failed."));
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Shared With Me
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Encrypted documents shared with your TrustVault account by other users.
        </p>
      </div>

      {loading ? (
        <SkeletonTable rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadShares} />
      ) : shares.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No shared documents yet"
          description="When another TrustVault user shares a document with your email, it will appear here."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {shares.map((share) => {
            const doc = share.document;
            if (!doc) return null;
            const isDownloader = share.permission === "downloader";

            return (
              <div
                key={share.id}
                className="glass-card flex flex-col justify-between rounded-2xl p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <FileTypeIcon mimeType={doc.mimeType} fileName={doc.originalName} />
                      <div className="min-w-0">
                        <h3 className="truncate text-base font-bold text-slate-900 dark:text-white">
                          {doc.originalName}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {formatBytes(doc.fileSize)} • Shared by{" "}
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {share.owner?.fullName || share.owner?.email}
                          </span>
                        </p>
                      </div>
                    </div>
                    <FileExtensionBadge mimeType={doc.mimeType} fileName={doc.originalName} />
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                        isDownloader
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                          : "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300"
                      }`}
                    >
                      <Lock className="h-3 w-3" />
                      {share.permission}
                    </span>

                    {share.expiresAt && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        <Clock className="h-3 w-3" />
                        Expires {formatDate(share.expiresAt)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-5 flex items-center gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <Link
                    to={`/documents/${doc.id}/preview`}
                    className="btn-primary flex-1 py-2 text-xs"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Preview
                  </Link>
                  {isDownloader && (
                    <button
                      type="button"
                      onClick={() => handleDownload(doc)}
                      disabled={downloadingId === doc.id}
                      className="btn-secondary flex-1 py-2 text-xs"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {downloadingId === doc.id ? "Decrypting..." : "Download"}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
