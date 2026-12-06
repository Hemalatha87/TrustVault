export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function formatDate(isoString) {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatRelativeTime(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function getFileCategory(mimeType = "", name = "") {
  const lower = `${mimeType} ${name}`.toLowerCase();
  if (mimeType === "application/pdf" || lower.endsWith(".pdf")) return "pdf";
  if (
    mimeType.includes("word") ||
    lower.endsWith(".doc") ||
    lower.endsWith(".docx")
  ) {
    return "word";
  }
  if (mimeType.startsWith("image/") || /\.(png|jpe?g)$/.test(lower)) {
    return "image";
  }
  return "other";
}

export function getFileExtensionLabel(mimeType = "", name = "") {
  const match = String(name).toLowerCase().match(/\.([a-z0-9]+)$/);
  if (match) return match[1].toUpperCase();
  if (mimeType === "application/pdf") return "PDF";
  if (mimeType === "image/png") return "PNG";
  if (mimeType === "image/jpeg") return "JPG";
  if (mimeType.includes("wordprocessingml")) return "DOCX";
  if (mimeType === "application/msword") return "DOC";
  return "FILE";
}

export async function extractApiError(error, fallback = "Something went wrong.") {
  if (!error) return fallback;
  const data = error?.response?.data;
  if (data instanceof Blob) {
    try {
      const text = await data.text();
      const parsed = JSON.parse(text);
      return parsed.message || fallback;
    } catch {
      return fallback;
    }
  }
  if (data && typeof data.message === "string") {
    return data.message;
  }
  if (error.message === "Network Error") {
    return "Unable to reach the TrustVault backend server. Please ensure it is running.";
  }
  return error.message || fallback;
}

export function extractFilenameFromDisposition(disposition, fallback = "document") {
  if (!disposition || typeof disposition !== "string") return fallback;
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match && utf8Match[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      // fall through
    }
  }
  const asciiMatch = disposition.match(/filename="([^"]+)"/i);
  if (asciiMatch && asciiMatch[1]) {
    return asciiMatch[1];
  }
  return fallback;
}

export function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename || "document";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
