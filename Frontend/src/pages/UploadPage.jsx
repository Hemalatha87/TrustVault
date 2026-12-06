import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  UploadCloud,
  ShieldCheck,
  CheckCircle2,
  X,
  Eye,
  Share2,
  FileWarning,
} from "lucide-react";
import { uploadDocument } from "../api/documentsApi";
import { extractApiError, formatBytes } from "../utils/formatters";
import { useToast } from "../context/ToastContext";
import { FileTypeIcon } from "../components/FileBadge";

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXT = [".pdf", ".doc", ".docx", ".jpg", ".jpeg", ".png"];

export default function UploadPage() {
  const [selectedFile, setSelectedFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState("");
  const [uploadedDoc, setUploadedDoc] = useState(null);

  const inputRef = useRef(null);
  const toast = useToast();

  const validateFile = (file) => {
    if (!file) return null;
    const lower = file.name.toLowerCase();
    const validExt = ALLOWED_EXT.some((ext) => lower.endsWith(ext));
    if (!validExt) {
      return "Unsupported file type. Only PDF, DOC, DOCX, JPG, JPEG, and PNG files are allowed.";
    }
    if (file.size === 0) {
      return "Cannot upload an empty file.";
    }
    if (file.size > MAX_BYTES) {
      return "File exceeds the 10 MB maximum upload limit.";
    }
    return null;
  };

  const handleSelectFile = (file) => {
    setErrorMsg("");
    setUploadedDoc(null);
    setProgress(0);
    const validationError = validateFile(file);
    if (validationError) {
      setErrorMsg(validationError);
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleSelectFile(file);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setErrorMsg("");
    setProgress(0);

    try {
      const data = await uploadDocument(selectedFile, setProgress);
      setUploadedDoc(data.document);
      setSelectedFile(null);
      toast.success("Document encrypted with AES-256-GCM and stored securely.");
    } catch (err) {
      const msg = await extractApiError(err, "Upload failed.");
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Upload & Encrypt Document
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Files are validated by magic-byte signature and encrypted with AES-256-GCM before
          touching storage.
        </p>
      </div>

      <div className="glass-card rounded-2xl p-6 sm:p-8">
        {/* Drop Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-10 text-center transition-all ${
            dragging
              ? "border-indigo-500 bg-indigo-50/70 dark:border-indigo-400 dark:bg-indigo-500/10"
              : "border-slate-300 hover:border-indigo-400 hover:bg-slate-50/60 dark:border-slate-700 dark:hover:border-indigo-500/60 dark:hover:bg-slate-800/30"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleSelectFile(file);
              e.target.value = "";
            }}
          />
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400">
            <UploadCloud className="h-7 w-7" />
          </div>
          <p className="text-base font-semibold text-slate-900 dark:text-white">
            Drop your document here, or{" "}
            <span className="text-indigo-600 dark:text-indigo-400">browse files</span>
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Supported: PDF, DOC, DOCX, JPG, JPEG, PNG • Maximum 10 MB
          </p>
        </div>

        {errorMsg && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            <FileWarning className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Selected File Preview */}
        {selectedFile && (
          <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-900/70">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <FileTypeIcon mimeType={selectedFile.type} fileName={selectedFile.name} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {selectedFile.name}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {formatBytes(selectedFile.size)}
                  </p>
                </div>
              </div>
              {!uploading && (
                <button
                  type="button"
                  onClick={() => setSelectedFile(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-600 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {uploading && (
              <div className="mt-4 space-y-2">
                <div className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                  <span>
                    {progress < 100
                      ? "Uploading & validating signature..."
                      : "Encrypting with AES-256-GCM..."}
                  </span>
                  <span className="font-mono">{progress}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-emerald-500 transition-all duration-200"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={handleUpload}
                disabled={uploading}
                className="btn-primary"
              >
                <ShieldCheck className="h-4 w-4" />
                {uploading ? "Encrypting & Uploading..." : "Encrypt & Upload"}
              </button>
            </div>
          </div>
        )}

        {/* Success Card */}
        {uploadedDoc && (
          <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 dark:border-emerald-900/50 dark:bg-emerald-950/30 animate-slide-up">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                  Encrypted & Stored Successfully
                </h3>
                <p className="mt-1 truncate text-xs text-emerald-700 dark:text-emerald-300">
                  {uploadedDoc.originalName} ({formatBytes(uploadedDoc.fileSize)})
                </p>
                <div className="mt-4 flex flex-wrap gap-2.5">
                  <Link
                    to={`/documents/${uploadedDoc.id}/preview`}
                    className="btn-primary py-2 text-xs"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Preview Document
                  </Link>
                  <Link
                    to={`/share-link/${uploadedDoc.id}`}
                    className="btn-secondary py-2 text-xs"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    Share or Create Link
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Security Guarantee Notice */}
      <div className="glass-card flex items-start gap-3.5 rounded-2xl p-4 text-xs text-slate-600 dark:text-slate-400">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
        <p className="leading-relaxed">
          Your uploaded file is buffered in memory, verified against file magic bytes, and
          encrypted using a unique 256-bit HKDF-derived key and random IV before ciphertext is
          written to isolated storage.
        </p>
      </div>
    </div>
  );
}
