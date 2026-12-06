import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { History, Eye, Download, User, Link2, FolderLock } from "lucide-react";
import { listDocuments, getDocumentHistory } from "../api/documentsApi";
import { extractApiError, formatDate } from "../utils/formatters";
import { SkeletonTable } from "../components/LoadingSkeleton";
import EmptyState from "../components/EmptyState";
import ErrorState from "../components/ErrorState";

export default function AccessHistoryPage() {
  const { id: routeDocId } = useParams();

  const [documents, setDocuments] = useState([]);
  const [selectedDocId, setSelectedDocId] = useState(routeDocId || "");
  const [history, setHistory] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [error, setError] = useState("");
  const [actionFilter, setActionFilter] = useState("all");

  const loadDocuments = useCallback(async () => {
    setLoadingDocs(true);
    setError("");
    try {
      const data = await listDocuments();
      const docs = data.documents || [];
      setDocuments(docs);
      if (routeDocId && docs.some((d) => d.id === routeDocId)) {
        setSelectedDocId(routeDocId);
      } else if (docs.length > 0 && !selectedDocId) {
        setSelectedDocId(docs[0].id);
      }
    } catch (err) {
      setError(await extractApiError(err, "Failed to load documents."));
    } finally {
      setLoadingDocs(false);
    }
  }, [routeDocId]);

  const loadHistory = useCallback(async (docId) => {
    if (!docId) return;
    setLoadingHistory(true);
    setError("");
    try {
      const data = await getDocumentHistory(docId);
      setHistory(data.history || []);
    } catch (err) {
      setError(await extractApiError(err, "Failed to load access history."));
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  useEffect(() => {
    if (selectedDocId) {
      loadHistory(selectedDocId);
    }
  }, [selectedDocId, loadHistory]);

  const filteredHistory = useMemo(() => {
    if (actionFilter === "all") return history;
    return history.filter((item) => item.action === actionFilter);
  }, [history, actionFilter]);

  const viewCount = history.filter((h) => h.action === "view").length;
  const downloadCount = history.filter((h) => h.action === "download").length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Access History & Audit Log
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Inspect every view and download event recorded for your encrypted documents.
        </p>
      </div>

      {loadingDocs ? (
        <SkeletonTable rows={5} />
      ) : documents.length === 0 ? (
        <EmptyState
          icon={FolderLock}
          title="No documents to audit"
          description="Upload a document to start recording owner, recipient, and public link access events."
          action={
            <Link to="/upload" className="btn-primary">
              Upload Document
            </Link>
          }
        />
      ) : (
        <>
          <div className="glass-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
              <select
                value={selectedDocId}
                onChange={(e) => setSelectedDocId(e.target.value)}
                className="input-field sm:max-w-xs"
              >
                {documents.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.originalName}
                  </option>
                ))}
              </select>

              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                className="input-field sm:w-44"
              >
                <option value="all">All Actions</option>
                <option value="view">Views Only</option>
                <option value="download">Downloads Only</option>
              </select>
            </div>

            <div className="flex items-center gap-3 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                <Eye className="h-3.5 w-3.5" />
                {viewCount} Views
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">
                <Download className="h-3.5 w-3.5" />
                {downloadCount} Downloads
              </span>
            </div>
          </div>

          {loadingHistory ? (
            <SkeletonTable rows={5} />
          ) : error ? (
            <ErrorState message={error} onRetry={() => loadHistory(selectedDocId)} />
          ) : filteredHistory.length === 0 ? (
            <EmptyState
              icon={History}
              title="No access events recorded"
              description="No view or download events match your selected filter for this document."
            />
          ) : (
            <div className="glass-card overflow-hidden rounded-2xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200/80 bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3.5">Action</th>
                      <th className="px-4 py-3.5">Visitor</th>
                      <th className="px-4 py-3.5">Visitor Type</th>
                      <th className="px-5 py-3.5 text-right">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredHistory.map((entry) => (
                      <tr
                        key={entry.id}
                        className="transition hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                      >
                        <td className="px-5 py-3.5">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                              entry.action === "download"
                                ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300"
                                : "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                            }`}
                          >
                            {entry.action === "download" ? (
                              <Download className="h-3 w-3" />
                            ) : (
                              <Eye className="h-3 w-3" />
                            )}
                            {entry.action}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          {entry.user ? (
                            <div className="flex items-center gap-2">
                              <User className="h-4 w-4 text-slate-400" />
                              <div>
                                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                                  {entry.user.fullName}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  {entry.user.email}
                                </p>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                              <Link2 className="h-4 w-4 text-emerald-500" />
                              Anonymous Link Visitor
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs capitalize text-slate-600 dark:text-slate-300">
                          {String(entry.visitorType || "").replace("_", " ")}
                        </td>
                        <td className="px-5 py-3.5 text-right text-xs text-slate-500 dark:text-slate-400">
                          {formatDate(entry.timestamp)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
