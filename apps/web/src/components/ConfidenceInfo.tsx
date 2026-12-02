import { Info } from "lucide-react";
import { useId, useState } from "react";

// Mirrors the penalties in packages/core/src/scoring.ts; update both together.
const PENALTIES: [amount: string, reason: string][] = [
  ["−25%", "for each value not found on the document line it came from"],
  ["−10%", "for each failed warning check"],
  ["−10%", "if the AI needed a second attempt to extract the data from the document"],
];

/**
 * An info icon that explains how the confidence score is calculated.
 * Shows on hover, and on click so it also works on touch screens.
 */
export function ConfidenceInfo() {
  const tipId = useId();
  // Hover is handled in CSS; this tracks a click, which hover alone can't cover on touch.
  const [open, setOpen] = useState(false);
  return (
    <span className="group relative inline-flex align-middle">
      <button
        type="button"
        aria-label="How the confidence score is calculated"
        aria-describedby={tipId}
        onClick={() => {
          setOpen((value) => !value);
        }}
        onBlur={() => {
          setOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
        className="inline-flex cursor-help rounded-full text-subtle hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <Info className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
      <span
        id={tipId}
        role="tooltip"
        className={`pointer-events-none absolute top-full right-0 z-10 mt-2 w-72 rounded-lg border border-accent bg-accent-soft px-3 py-2 text-left text-xs leading-snug font-normal tracking-normal whitespace-normal text-accent-ink shadow-md transition-opacity group-hover:opacity-100 ${open ? "opacity-100" : "opacity-0"}`}
      >
        How safe it is to approve this document without reviewing it yourself. It starts at 100%,
        then goes down:
        {/* Spans, not a list: the tooltip sits inside a <span>, which can't hold a <ul>. */}
        <span className="mt-2 flex flex-col gap-1.5">
          {PENALTIES.map(([amount, reason]) => (
            // The amount gets its own column so wrapped lines indent under the text, not under it.
            <span key={reason} className="flex gap-2">
              <span className="w-8 shrink-0 font-semibold tabular-nums">{amount}</span>
              <span>{reason}</span>
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}
