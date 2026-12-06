import { FileText, FileImage, File } from "lucide-react";
import { getFileCategory, getFileExtensionLabel } from "../utils/formatters";

const STYLE_MAP = {
  pdf: {
    Icon: FileText,
    bg: "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400",
    pill: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-800/50",
  },
  word: {
    Icon: FileText,
    bg: "bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400",
    pill: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-800/50",
  },
  image: {
    Icon: FileImage,
    bg: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400",
    pill: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-800/50",
  },
  other: {
    Icon: File,
    bg: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
    pill: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  },
};

export function FileTypeIcon({ mimeType, fileName, size = "md" }) {
  const category = getFileCategory(mimeType, fileName);
  const { Icon, bg } = STYLE_MAP[category];
  const dims = size === "lg" ? "h-12 w-12" : "h-10 w-10";
  const iconDims = size === "lg" ? "h-6 w-6" : "h-5 w-5";

  return (
    <div className={`flex shrink-0 items-center justify-center rounded-xl ${dims} ${bg}`}>
      <Icon className={iconDims} />
    </div>
  );
}

export function FileExtensionBadge({ mimeType, fileName }) {
  const category = getFileCategory(mimeType, fileName);
  const label = getFileExtensionLabel(mimeType, fileName);
  const { pill } = STYLE_MAP[category];

  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${pill}`}>
      {label}
    </span>
  );
}
