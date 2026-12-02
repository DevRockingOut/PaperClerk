import { Download } from "lucide-react";
import type { ReactNode } from "react";
import { api } from "../api/client";
import type { DocumentStatus } from "../api/types";

// Mirrors the API's export filter (export.controller.ts).
const EXPORTABLE = new Set<DocumentStatus>(["approved", "auto_approved"]);

export function isExportable(status: DocumentStatus): boolean {
  return EXPORTABLE.has(status);
}

/** Compact, so it fits a card header without making it taller. Also used by "View original". */
export const CARD_BUTTON_STYLE =
  "inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1 text-[13px] font-medium text-ink transition-colors";

/** Downloads the CSV of the given documents; disabled while none are chosen. */
export function ExportButton({
  useCase,
  ids,
  children,
}: {
  useCase: string;
  ids: readonly string[];
  children: ReactNode;
}) {
  if (ids.length === 0) {
    return (
      <span aria-disabled="true" className={`${CARD_BUTTON_STYLE} cursor-not-allowed opacity-40`}>
        <Download className="h-4 w-4" />
        {children}
      </span>
    );
  }
  return (
    <a
      href={api.exportCsvUrl(useCase, ids)}
      download
      className={`${CARD_BUTTON_STYLE} hover:bg-well`}
    >
      <Download className="h-4 w-4" />
      {children}
    </a>
  );
}
