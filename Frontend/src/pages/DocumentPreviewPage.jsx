import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Download,
  Share2,
  History,
  Lock,
  ZoomIn,
  ZoomOut,
  FileText,
  ShieldAlert,
} from "lucide-react";
import {
  getDocumentById,
  previewDocumentBlob,
  downloadDocumentBlob,
} from "../api/documentsApi";
import {
  extractApiError,
  formatBytes,
  formatDate,
  getFileCategory,
  triggerBlobDownload,
} from "../utils/formatters";
import { useToast } from "../context/ToastContext";
import ErrorState from "../components/ErrorState";
import { FileExtensionBadge } from "../components/FileBadge";

export default function DocumentPreviewPage() {
  const { id } = useParams();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [docMeta, setDocMeta] = useState(null);
  const [accessRole, setAccessRole] = useState("viewer");
  const [previewUrl, setPreviewUrl] = useState("");
  const [zoom, setZoom] = useState(1);
  const [downloading, setDownloading] = useState(false);

  const loadDocument = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const metaRes = await getDocumentById(id);
      setDocMeta(metaRes.document);
      setAccessRole(metaRes.accessRole);

      const category = getFileCategory(
        metaRes.document.mimeType,
        metaRes.document.originalName
      );

      // Load decrypted Blob for preview (also logs a 'view' access history entry)
      const blobRes = await previewDocumentBlob(id);
      if (category === "pdf" || category === "image") {
        const objUrl = URL.createObjectURL(blobRes.blob);
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return objUrl;
        });
      }
    } catch (err) {
      setError(await extractApiError(err, "Unable to decrypt or load this document."));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDocument();
    return () => {
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return "";
      });
    };
  }, [loadDocument]);

  const handleDownload = async () => {
    if (!docMeta) return;
    setDownloading(true);
    try {
      const { blob, filename } = await downloadDocumentBlob(
        docMeta.id,
        docMeta.originalName
      );
      triggerBlobDownload(blob, filename);
      toast.success("Document decrypted and downloaded.");
    } catch (err) {
      toast.error(await extractApiError(err, "Download failed."));
    } finally {
      setDownloading(false);
    }
  };

  const category = docMeta
    ? getFileCategory(docMeta.mimeType, docMeta.originalName)
    : "other";
  const canDownload = accessRole === "owner" || accessRole === "downloader";

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <Link
            to={accessRole === "owner" ? "/documents" : "/shared-with-me"}
            className="btn-secondary p-2.5"
            aria-label="Back"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-xl font-bold text-slate-900 dark:text-white">
              {docMeta?.originalName || "Document Preview"}
            </h1>
            {docMeta && (
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <FileExtensionBadge
                  mimeType={docMeta.mimeType}
                  fileName={docMeta.originalName}
                />
                <span>{formatBytes(docMeta.fileSize)}</span>
                <span>•</span>
                <span>Uploaded {formatDate(docMeta.createdAt)}</span>
                <span>•</span>
                <span className="inline-flex items-center gap-1 font-semibold capitalize text-indigo-600 dark:text-indigo-400">
                  <Lock className="h-3 w-3" />
                  Access: {accessRole}
                </span>
              </div>
            )}
          </div>
        </div>

        {docMeta && (
          <div className="flex flex-wrap items-center gap-2">
            {accessRole === "owner" && (
              <>
                <Link to={`/documents/${docMeta.id}/history`} className="btn-secondary py-2">
                  <History className="h-4 w-4" />
                  History
                </Link>
                <Link to={`/share-link/${docMeta.id}`} className="btn-secondary py-2">
                  <Share2 className="h-4 w-4" />
                  Share
                </Link>
              </>
            )}
            {canDownload ? (
              <button
                type="button"
                onClick={handleDownload}
                disabled={downloading}
                className="btn-primary py-2"
              >
                <Download className="h-4 w-4" />
                {downloading ? "Decrypting..." : "Download"}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700 dark:border-amber-800/50 dark:bg-amber-500/10 dark:text-amber-300">
                <ShieldAlert className="h-3.5 w-3.5" />
                Viewer Only (Download Disabled)
              </span>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <div className="glass-card flex h-[540px] animate-pulse items-center justify-center rounded-2xl">
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
            Decrypting document with AES-256-GCM...
          </p>
        </div>
      ) : error ? (
        <ErrorState
          title="Unable to preview document"
          message={error}
          onRetry={loadDocument}
        />
      ) : category === "pdf" && previewUrl ? (
        <div className="glass-card overflow-hidden rounded-2xl">
          <iframe
            src={previewUrl}
            title={docMeta.originalName}
            className="h-[75vh] w-full border-0 bg-white"
          />
        </div>
      ) : category === "image" && previewUrl ? (
        <div className="glass-card overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-2.5 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Image Preview ({Math.round(zoom * 100)}%)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))}
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="flex max-h-[75vh] items-center justify-center overflow-auto bg-slate-100/70 p-6 dark:bg-slate-950/70">
            <img
              src={previewUrl}
              alt={docMeta.originalName}
              style={{ transform: `scale(${zoom})` }}
              className="max-h-[65vh] rounded-lg object-contain shadow-lg transition-transform duration-150"
            />
          </div>
        </div>
      ) : (
        <div className="glass-card flex flex-col items-center justify-center rounded-2xl px-6 py-16 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400">
            <FileText className="h-7 w-7" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Inline preview unavailable for Word documents
          </h3>
          <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
            Your file was decrypted and verified successfully, but browsers cannot render
            DOC/DOCX binaries inline.
          </p>
          {canDownload && (
            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="btn-primary mt-5"
            >
              <Download className="h-4 w-4" />
              {downloading ? "Decrypting..." : "Download Decrypted File"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
