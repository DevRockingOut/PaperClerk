import type { DocumentStatus } from "../api/types";

const STYLES: Record<DocumentStatus, { label: string; className: string }> = {
  processing: { label: "Processing", className: "bg-slate-100 text-slate-600 animate-pulse" },
  auto_approved: { label: "Auto-approved", className: "bg-green-100 text-green-800" },
  needs_review: { label: "Needs review", className: "bg-amber-100 text-amber-800" },
  failed: { label: "Failed", className: "bg-red-100 text-red-800" },
  approved: { label: "Approved", className: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Rejected", className: "bg-slate-200 text-slate-700" },
};

export function StatusBadge({ status }: { status: DocumentStatus }) {
  const { label, className } = STYLES[status];
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${className}`}>
      {label}
    </span>
  );
}
