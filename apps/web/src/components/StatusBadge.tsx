import type { DocumentStatus } from "../api/types";

/**
 * One palette per status, shared by the badge and anything else that should
 * read as "the same state" (the Review page's confidence ring).
 * `stroke`/`track` mirror the badge's text and background colors.
 */
export const STATUS_TONES: Record<
  DocumentStatus,
  { label: string; badge: string; text: string; stroke: string; track: string }
> = {
  processing: {
    label: "Processing",
    badge: "bg-well text-muted animate-pulse",
    text: "text-muted",
    stroke: "stroke-muted",
    track: "stroke-well",
  },
  auto_approved: {
    label: "Auto-approved",
    badge: "bg-green-100 text-green-800",
    text: "text-green-800",
    stroke: "stroke-green-800",
    track: "stroke-green-100",
  },
  needs_review: {
    label: "Needs review",
    badge: "bg-accent-soft text-accent-ink",
    text: "text-accent-ink",
    stroke: "stroke-accent-ink",
    track: "stroke-accent-soft",
  },
  failed: {
    label: "Failed",
    badge: "bg-red-100 text-red-800",
    text: "text-red-800",
    stroke: "stroke-red-800",
    track: "stroke-red-100",
  },
  approved: {
    label: "Approved by you",
    badge: "bg-emerald-100 text-emerald-800",
    text: "text-emerald-800",
    stroke: "stroke-emerald-800",
    track: "stroke-emerald-100",
  },
  rejected: {
    label: "Rejected",
    badge: "bg-well text-muted",
    text: "text-muted",
    stroke: "stroke-muted",
    track: "stroke-well",
  },
};

export function StatusBadge({ status }: { status: DocumentStatus }) {
  const { label, badge } = STATUS_TONES[status];
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${badge}`}>
      {label}
    </span>
  );
}
