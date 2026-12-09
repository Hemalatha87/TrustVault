import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Shield,
  Lock,
  Eye,
  Download,
  Clock,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  FileText,
} from "lucide-react";
import { getShareLinkInfo, accessShareLinkBlob } from "../api/sharesApi";
import {
  extractApiError,
  formatBytes,
  formatDate,
  getFileCategory,
  triggerBlobDownload,
} from "../utils/formatters";
import { useTheme } from "../context/ThemeContext";
import { useToast } from "../context/ToastContext";
import { FileTypeIcon, FileExtensionBadge } from "../components/FileBadge";
import AccessCountdown, { isAccessExpired } from "../components/AccessCountdown";

function createPublicSessionId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === "x" ? random : (random & 0x3) | 0x8).toString(16);
  });
}

export default function PublicSharePage() {
  const { token } = useParams();
  const { theme, toggleTheme } = useTheme();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [shareInfo, setShareInfo] = useState(null);
  const [linkError, setLinkError] = useState(null);

  const [password, setPassword] = useState("");
  const [accessing, setAccessing] = useState(false);
  const [accessError, setAccessError] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewPage, setPreviewPage] = useState(1);
  const [previewPageCount, setPreviewPageCount] = useState(1);
  const [unlocked, setUnlocked] = useState(false);
  const [publicSessionId] = useState(createPublicSessionId);
  const [accessExpired, setAccessExpired] = useState(false);

  const expireAccess = useCallback((message = "This time-limited sharing link has expired.", status = 410) => {
    if (status === 410) setAccessExpired(true);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return "";
    });
    setUnlocked(false);
    setLinkError({ status, message });
  }, []);

  const fetchLinkMetadata = useCallback(async () => {
    setLoading(true);
    setLinkError(null);
    try {
      const data = await getShareLinkInfo(token);
      setShareInfo(data.share);
    } catch (err) {
      const msg = await extractApiError(
        err,
        "This sharing link is invalid or unavailable."
      );
      setLinkError({ status: err?.response?.status, message: msg });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchLinkMetadata();
    return () => {
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return "";
      });
    };
  }, [fetchLinkMetadata]);

  const handleAccess = async (action = "view", pageNumber = 1) => {
    if (!shareInfo) return;
    if (isAccessExpired(shareInfo.expiresAt)) {
      expireAccess();
      return;
    }
    setAccessing(true);
    setAccessError("");

    try {
      const payload = { action };
      if (action === "view") {
        payload.page = pageNumber;
        payload.sessionId = publicSessionId;
      }
      if (shareInfo.passwordProtected) {
        payload.password = password;
      }

      const res = await accessShareLinkBlob(
        token,
        payload,
        shareInfo.document?.originalName
      );
      if (isAccessExpired(shareInfo.expiresAt)) {
        expireAccess();
        return;
      }

      if (action === "download") {
        triggerBlobDownload(res.blob, res.filename);
        toast.success("Decrypted document downloaded.");
      } else {
        setUnlocked(true);
        const objUrl = URL.createObjectURL(res.blob);
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return objUrl;
        });
        setPreviewPage(res.pageNumber);
        setPreviewPageCount(res.pageCount);
      }
    } catch (err) {
      const msg = await extractApiError(err, "Unable to access shared document.");
      if (err?.response?.status === 410 || err?.response?.status === 403) {
        expireAccess(msg, err.response.status);
        return;
      }
      setAccessError(msg);
      toast.error(msg);
    } finally {
      setAccessing(false);
    }
  };

  const handlePreviewPageChange = (pageNumber) => handleAccess("view", pageNumber);

  const doc = shareInfo?.document;
  const category = doc ? getFileCategory(doc.mimeType, doc.originalName) : "other";
  const canDownload = shareInfo?.permission === "downloader";

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090d16]">
      <header className="border-b border-slate-200/80 bg-white/80 backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-950/75">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-emerald-500 text-white">
              <Shield className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              TrustVault
            </span>
          </Link>

          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            aria-label="Toggle theme"
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        {loading ? (
          <div className="glass-card flex h-64 animate-pulse items-center justify-center rounded-2xl">
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Validating secure sharing token...
            </p>
          </div>
        ) : linkError ? (
          <div className="glass-card mx-auto max-w-lg rounded-2xl p-8 text-center shadow-xl">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400">
              <ShieldAlert className="h-7 w-7" />
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              {linkError.status === 410
                ? accessExpired ? "Access Expired" : "Sharing Link Expired"
                : linkError.status === 403
                  ? "Sharing Link Revoked"
                  : linkError.status === 429
                    ? "Too Many Requests"
                    : "Link Unavailable"}
            </h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              {linkError.message}
            </p>
            <Link to="/" className="btn-secondary mt-6">
              Return to TrustVault
            </Link>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Document Metadata & Access Controls */}
            <div className="glass-card rounded-2xl p-6 shadow-lg">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex min-w-0 items-center gap-3.5">
                  <FileTypeIcon mimeType={doc?.mimeType} fileName={doc?.originalName} size="lg" />
                  <div className="min-w-0">
                    <h1 className="truncate text-lg font-bold text-slate-900 dark:text-white">
                      {doc?.originalName}
                    </h1>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <FileExtensionBadge
                        mimeType={doc?.mimeType}
                        fileName={doc?.originalName}
                      />
                      <span>{formatBytes(doc?.fileSize)}</span>
                      <span>•</span>
                      <span className="capitalize font-semibold text-indigo-600 dark:text-indigo-400">
                        {shareInfo.permission} access
                      </span>
                      {shareInfo.expiresAt && (
                        <>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            Expires {formatDate(shareInfo.expiresAt)}
                          </span>
                          <AccessCountdown expiresAt={shareInfo.expiresAt} onExpire={expireAccess} />
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {!shareInfo.passwordProtected && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleAccess("view")}
                      disabled={accessing}
                      className="btn-primary py-2"
                    >
                      <Eye className="h-4 w-4" />
                      {accessing ? "Decrypting..." : "Preview Document"}
                    </button>
                    {canDownload && (
                      <button
                        type="button"
                        onClick={() => handleAccess("download")}
                        disabled={accessing}
                        className="btn-secondary py-2"
                      >
                        <Download className="h-4 w-4" />
                        Download
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Password Form */}
              {shareInfo.passwordProtected && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAccess("view");
                  }}
                  className="mt-5 border-t border-slate-200/80 pt-5 dark:border-slate-800"
                >
                  <label className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
                    <Lock className="h-4 w-4 text-indigo-500" />
                    This link is password protected
                  </label>
                  <div className="flex flex-col gap-2.5 sm:flex-row">
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter access password"
                      className="input-field flex-1"
                      required
                    />
                    <button
                      type="submit"
                      disabled={accessing}
                      className="btn-primary shrink-0"
                    >
                      <Eye className="h-4 w-4" />
                      {accessing ? "Unlocking..." : "Unlock & Preview"}
                    </button>
                    {canDownload && (
                      <button
                        type="button"
                        onClick={() => handleAccess("download")}
                        disabled={accessing || !password}
                        className="btn-secondary shrink-0"
                      >
                        <Download className="h-4 w-4" />
                        Download
                      </button>
                    )}
                  </div>
                </form>
              )}

              {accessError && (
                <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                  {accessError}
                </div>
              )}
            </div>

            {/* Secure Raster Preview Container */}
            {unlocked && previewUrl && (
              <div className="glass-card overflow-hidden rounded-2xl">
                {previewPageCount > 1 && (
                  <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-2.5 dark:border-slate-800">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Page {previewPage} of {previewPageCount}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handlePreviewPageChange(previewPage - 1)}
                        disabled={accessing || previewPage <= 1}
                        aria-label="Previous preview page"
                        className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePreviewPageChange(previewPage + 1)}
                        disabled={accessing || previewPage >= previewPageCount}
                        aria-label="Next preview page"
                        className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
                <div className="flex max-h-[75vh] min-h-[320px] items-center justify-center overflow-auto bg-slate-100/70 p-4 dark:bg-slate-950/70">
                  <img
                    src={previewUrl}
                    alt={`${doc?.originalName} preview page ${previewPage}`}
                    className="max-h-[70vh] max-w-full rounded-lg object-contain shadow-lg"
                  />
                </div>
              </div>
            )}

            {unlocked && category === "word" && (
              <div className="glass-card flex flex-col items-center justify-center rounded-2xl px-6 py-12 text-center">
                <FileText className="mb-3 h-10 w-10 text-blue-500" />
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Secure Word document preview
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {canDownload
                    ? "This page is a watermarked preview. Download access is available for this link."
                    : "This link grants preview access only."}
                </p>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
