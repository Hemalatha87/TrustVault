import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Link2,
  UserPlus,
  Copy,
  Check,
  Lock,
  Clock,
  ShieldCheck,
  ExternalLink,
} from "lucide-react";
import { listDocuments } from "../api/documentsApi";
import { createShareLink, shareWithUser } from "../api/sharesApi";
import { extractApiError } from "../utils/formatters";
import { useToast } from "../context/ToastContext";
import { SkeletonTable } from "../components/LoadingSkeleton";
import EmptyState from "../components/EmptyState";
import ErrorState from "../components/ErrorState";

export default function CreateSharePage() {
  const { documentId: routeDocId } = useParams();
  const toast = useToast();

  const [documents, setDocuments] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [docsError, setDocsError] = useState("");
  const [mode, setMode] = useState("link"); // "link" | "user"

  const [selectedDocId, setSelectedDocId] = useState(routeDocId || "");
  const [permission, setPermission] = useState("viewer");

  // Link fields
  const [expiresInHours, setExpiresInHours] = useState("24");
  const [customExpiresAt, setCustomExpiresAt] = useState("");
  const [enablePassword, setEnablePassword] = useState(false);
  const [linkPassword, setLinkPassword] = useState("");
  const [creatingLink, setCreatingLink] = useState(false);
  const [generatedLink, setGeneratedLink] = useState(null);
  const [copied, setCopied] = useState(false);

  // User share fields
  const [recipientEmail, setRecipientEmail] = useState("");
  const [userExpiresAt, setUserExpiresAt] = useState("");
  const [sharingUser, setSharingUser] = useState(false);

  const loadDocuments = useCallback(async () => {
    setLoadingDocs(true);
    setDocsError("");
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
      setDocsError(await extractApiError(err, "Failed to load your documents."));
    } finally {
      setLoadingDocs(false);
    }
  }, [routeDocId]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const handleCreateLink = async (e) => {
    e.preventDefault();
    if (!selectedDocId) return;

    if (enablePassword && linkPassword.length < 4) {
      toast.error("Link password must be at least 4 characters.");
      return;
    }

    setCreatingLink(true);
    setGeneratedLink(null);
    try {
      const payload = {
        documentId: selectedDocId,
        permission,
      };
      if (expiresInHours === "custom") {
        if (!customExpiresAt) {
          toast.error("Please select a custom expiration date and time.");
          setCreatingLink(false);
          return;
        }
        payload.expiresAt = new Date(customExpiresAt).toISOString();
      } else {
        payload.expiresInHours = Number(expiresInHours);
      }
      if (enablePassword && linkPassword) {
        payload.password = linkPassword;
      }

      const data = await createShareLink(payload);
      const frontendUrl = `${window.location.origin}/share/${data.token}`;
      setGeneratedLink({
        url: frontendUrl,
        token: data.token,
        expiresAt: data.share?.expiresAt,
        permission: data.share?.permission,
        passwordProtected: data.share?.hasPassword,
      });
      setLinkPassword("");
      toast.success("Secure sharing link generated.");
    } catch (err) {
      toast.error(await extractApiError(err, "Failed to create sharing link."));
    } finally {
      setCreatingLink(false);
    }
  };

  const handleShareWithUser = async (e) => {
    e.preventDefault();
    if (!selectedDocId || !recipientEmail.trim()) return;

    setSharingUser(true);
    try {
      const payload = {
        documentId: selectedDocId,
        recipientEmail: recipientEmail.trim(),
        permission,
      };
      if (userExpiresAt) {
        payload.expiresAt = new Date(userExpiresAt).toISOString();
      }
      await shareWithUser(payload);
      toast.success(`Shared securely with ${recipientEmail.trim()}.`);
      setRecipientEmail("");
      setUserExpiresAt("");
    } catch (err) {
      toast.error(await extractApiError(err, "Failed to share document."));
    } finally {
      setSharingUser(false);
    }
  };

  const handleCopy = async () => {
    if (!generatedLink?.url) return;
    await navigator.clipboard.writeText(generatedLink.url);
    setCopied(true);
    toast.success("Share link copied to clipboard.");
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Share & Create Secure Link
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Generate SHA-256 hashed public links with expiration and passwords, or share directly
          with registered TrustVault users.
        </p>
      </div>

      {loadingDocs ? (
        <SkeletonTable rows={4} />
      ) : docsError ? (
        <ErrorState message={docsError} onRetry={loadDocuments} />
      ) : documents.length === 0 ? (
        <EmptyState
          icon={Link2}
          title="Upload a document first"
          description="You need at least one encrypted document in your vault before creating a share."
          action={
            <Link to="/upload" className="btn-primary">
              Upload Document
            </Link>
          }
        />
      ) : (
        <div className="glass-card rounded-2xl p-6 sm:p-8">
          {/* Mode Switcher */}
          <div className="mb-6 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setMode("link")}
              className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold transition ${
                mode === "link"
                  ? "bg-white text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-400"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              <Link2 className="h-4 w-4" />
              Secure Share Link
            </button>
            <button
              type="button"
              onClick={() => setMode("user")}
              className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold transition ${
                mode === "user"
                  ? "bg-white text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-400"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              <UserPlus className="h-4 w-4" />
              Share with User
            </button>
          </div>

          {/* Common Document & Permission Selectors */}
          <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Select Document
              </label>
              <select
                value={selectedDocId}
                onChange={(e) => setSelectedDocId(e.target.value)}
                className="input-field"
              >
                {documents.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.originalName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Permission Level
              </label>
              <select
                value={permission}
                onChange={(e) => setPermission(e.target.value)}
                className="input-field"
              >
                <option value="viewer">Viewer (Preview only)</option>
                <option value="downloader">Downloader (Preview & Download)</option>
              </select>
            </div>
          </div>

          {mode === "link" ? (
            <form onSubmit={handleCreateLink} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Link Expiration
                  </label>
                  <div className="relative">
                    <Clock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                    <select
                      value={expiresInHours}
                      onChange={(e) => setExpiresInHours(e.target.value)}
                      className="input-field pl-10"
                    >
                      <option value="1">1 Hour</option>
                      <option value="24">24 Hours (Default)</option>
                      <option value="168">7 Days</option>
                      <option value="720">30 Days</option>
                      <option value="custom">Custom Date & Time</option>
                    </select>
                  </div>
                </div>

                {expiresInHours === "custom" && (
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                      Expiration Date & Time
                    </label>
                    <input
                      type="datetime-local"
                      value={customExpiresAt}
                      onChange={(e) => setCustomExpiresAt(e.target.value)}
                      className="input-field"
                      required
                    />
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Lock className="h-4 w-4 text-indigo-500" />
                    <div>
                      <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                        Password Protection
                      </span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">
                        Require a bcrypt-verified password to open this link
                      </span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={enablePassword}
                    onChange={(e) => setEnablePassword(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                </label>

                {enablePassword && (
                  <div className="mt-3">
                    <input
                      type="password"
                      value={linkPassword}
                      onChange={(e) => setLinkPassword(e.target.value)}
                      placeholder="Enter link password (min 4 characters)"
                      className="input-field"
                      required
                    />
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={creatingLink}
                className="btn-primary w-full py-2.5"
              >
                <ShieldCheck className="h-4 w-4" />
                {creatingLink ? "Generating Secure Link..." : "Generate Secure Link"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleShareWithUser} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Recipient Email (Registered TrustVault User)
                </label>
                <input
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="colleague@company.com"
                  className="input-field"
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Optional Expiration Date & Time
                </label>
                <input
                  type="datetime-local"
                  value={userExpiresAt}
                  onChange={(e) => setUserExpiresAt(e.target.value)}
                  className="input-field"
                />
              </div>

              <button
                type="submit"
                disabled={sharingUser}
                className="btn-primary w-full py-2.5"
              >
                <UserPlus className="h-4 w-4" />
                {sharingUser ? "Sharing Document..." : "Share with User"}
              </button>
            </form>
          )}

          {/* Generated Link Output */}
          {generatedLink && mode === "link" && (
            <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-5 dark:border-emerald-900/50 dark:bg-emerald-950/30 animate-slide-up">
              <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                Secure Link Ready (Shown Once)
              </p>
              <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">
                Only the SHA-256 hash is stored on the server. Copy this URL now before leaving
                this page.
              </p>

              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  readOnly
                  value={generatedLink.url}
                  className="input-field font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  className="btn-primary shrink-0"
                >
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? "Copied" : "Copy Link"}
                </button>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-300">
                <span>
                  Permission: <strong className="capitalize">{generatedLink.permission}</strong>
                  {generatedLink.passwordProtected ? " • Password Protected" : ""}
                </span>
                <Link
                  to={`/share/${generatedLink.token}`}
                  className="inline-flex items-center gap-1 font-semibold underline"
                >
                  Test Public Link
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
