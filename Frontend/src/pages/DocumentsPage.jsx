import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Search,
  UploadCloud,
  Eye,
  Download,
  Share2,
  Trash2,
  History,
  LayoutGrid,
  List,
  FolderLock,
  Lock,
} from "lucide-react";
import {
  listDocuments,
  downloadDocumentBlob,
  deleteDocument,
} from "../api/documentsApi";
import {
  extractApiError,
  formatBytes,
  formatDate,
  getFileCategory,
  triggerBlobDownload,
} from "../utils/formatters";
import { useToast } from "../context/ToastContext";
import { SkeletonTable } from "../components/LoadingSkeleton";
import EmptyState from "../components/EmptyState";
import ErrorState from "../components/ErrorState";
import ConfirmModal from "../components/ConfirmModal";
import { FileTypeIcon, FileExtensionBadge } from "../components/FileBadge";

export default function DocumentsPage() {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");
  const [viewMode, setViewMode] = useState("table");
  const [downloadingId, setDownloadingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const toast = useToast();

  const fetchDocuments = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await listDocuments();
      setDocuments(data.documents || []);
    } catch (err) {
      setError(await extractApiError(err, "Failed to load your documents."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  const filteredDocuments = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = documents.filter((doc) => {
      const matchesSearch =
        !query || doc.originalName.toLowerCase().includes(query);
      const cat = getFileCategory(doc.mimeType, doc.originalName);
      const matchesType = typeFilter === "all" || cat === typeFilter;
      return matchesSearch && matchesType;
    });

    list.sort((a, b) => {
      if (sortBy === "oldest") return new Date(a.createdAt) - new Date(b.createdAt);
      if (sortBy === "size") return (b.fileSize || 0) - (a.fileSize || 0);
      if (sortBy === "name") return a.originalName.localeCompare(b.originalName);
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    return list;
  }, [documents, search, typeFilter, sortBy]);

  const handleDownload = async (doc) => {
    setDownloadingId(doc.id);
    try {
      const { blob, filename } = await downloadDocumentBlob(doc.id, doc.originalName);
      triggerBlobDownload(blob, filename);
      toast.success(`Decrypted & downloaded "${doc.originalName}".`);
    } catch (err) {
      toast.error(await extractApiError(err, "Failed to download document."));
    } finally {
      setDownloadingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDocument(deleteTarget.id);
      setDocuments((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      toast.success(`Deleted "${deleteTarget.originalName}" permanently.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(await extractApiError(err, "Failed to delete document."));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            My Encrypted Documents
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Manage files stored in your private AES-256-GCM encrypted vault.
          </p>
        </div>

        <Link to="/upload" className="btn-primary">
          <UploadCloud className="h-4 w-4" />
          Upload New File
        </Link>
      </div>

      {/* Filters Bar */}
      <div className="glass-card flex flex-col gap-3 rounded-2xl p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by file name..."
            className="input-field pl-10"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="input-field w-auto"
          >
            <option value="all">All Types</option>
            <option value="pdf">PDF</option>
            <option value="word">Word (DOC/DOCX)</option>
            <option value="image">Images (PNG/JPG)</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="input-field w-auto"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="size">Largest First</option>
            <option value="name">Name (A–Z)</option>
          </select>

          <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`rounded-lg p-1.5 transition ${
                viewMode === "table"
                  ? "bg-white text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-400"
                  : "text-slate-500 hover:text-slate-700 dark:text-slate-400"
              }`}
              aria-label="Table view"
            >
              <List className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={`rounded-lg p-1.5 transition ${
                viewMode === "grid"
                  ? "bg-white text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-400"
                  : "text-slate-500 hover:text-slate-700 dark:text-slate-400"
              }`}
              aria-label="Grid view"
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <SkeletonTable rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchDocuments} />
      ) : filteredDocuments.length === 0 ? (
        <EmptyState
          icon={FolderLock}
          title={documents.length === 0 ? "No documents uploaded yet" : "No matching documents"}
          description={
            documents.length === 0
              ? "Upload PDFs, Word files, or images to encrypt and store them securely."
              : "Try adjusting your search query or file type filter."
          }
          action={
            documents.length === 0 ? (
              <Link to="/upload" className="btn-primary">
                Upload First Document
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setTypeFilter("all");
                }}
                className="btn-secondary"
              >
                Clear Filters
              </button>
            )
          }
        />
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredDocuments.map((doc) => (
            <div
              key={doc.id}
              className="glass-card flex flex-col justify-between rounded-2xl p-5 transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <FileTypeIcon mimeType={doc.mimeType} fileName={doc.originalName} size="lg" />
                  <FileExtensionBadge mimeType={doc.mimeType} fileName={doc.originalName} />
                </div>
                <h3 className="mt-4 truncate text-base font-bold text-slate-900 dark:text-white">
                  {doc.originalName}
                </h3>
                <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{formatBytes(doc.fileSize)}</span>
                  <span>•</span>
                  <span>{formatDate(doc.createdAt)}</span>
                </div>
                <div className="mt-3 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                  <Lock className="h-3 w-3" />
                  AES-256-GCM Encrypted
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <Link
                  to={`/documents/${doc.id}/preview`}
                  className="btn-secondary flex-1 py-2 text-xs"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Preview
                </Link>
                <button
                  type="button"
                  onClick={() => handleDownload(doc)}
                  disabled={downloadingId === doc.id}
                  className="btn-secondary flex-1 py-2 text-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  {downloadingId === doc.id ? "..." : "Download"}
                </button>
                <Link
                  to={`/share-link/${doc.id}`}
                  className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  title="Share document"
                >
                  <Share2 className="h-4 w-4" />
                </Link>
                <Link
                  to={`/documents/${doc.id}/history`}
                  className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  title="Access history"
                >
                  <History className="h-4 w-4" />
                </Link>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(doc)}
                  className="rounded-xl border border-rose-200 p-2 text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                  title="Delete document"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="glass-card overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200/80 bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3.5">Document</th>
                  <th className="px-4 py-3.5">Type</th>
                  <th className="px-4 py-3.5">Size</th>
                  <th className="px-4 py-3.5">Uploaded</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredDocuments.map((doc) => (
                  <tr
                    key={doc.id}
                    className="transition hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <FileTypeIcon mimeType={doc.mimeType} fileName={doc.originalName} />
                        <div className="min-w-0">
                          <Link
                            to={`/documents/${doc.id}/preview`}
                            className="block max-w-xs truncate font-semibold text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-400"
                          >
                            {doc.originalName}
                          </Link>
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                            <Lock className="h-3 w-3" />
                            AES-256-GCM
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <FileExtensionBadge mimeType={doc.mimeType} fileName={doc.originalName} />
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-600 dark:text-slate-300">
                      {formatBytes(doc.fileSize)}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400">
                      {formatDate(doc.createdAt)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <Link
                          to={`/documents/${doc.id}/preview`}
                          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                          title="Preview"
                        >
                          <Eye className="h-4 w-4" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleDownload(doc)}
                          disabled={downloadingId === doc.id}
                          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                          title="Download"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                        <Link
                          to={`/share-link/${doc.id}`}
                          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-emerald-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-emerald-400"
                          title="Share"
                        >
                          <Share2 className="h-4 w-4" />
                        </Link>
                        <Link
                          to={`/documents/${doc.id}/history`}
                          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-amber-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-amber-400"
                          title="Access History"
                        >
                          <History className="h-4 w-4" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(doc)}
                          className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                          title="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Encrypted Document"
        description={`Are you sure you want to permanently delete "${deleteTarget?.originalName}"? This removes the encrypted file, all active shares, and access history.`}
        confirmLabel="Delete Permanently"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
