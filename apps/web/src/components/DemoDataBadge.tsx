import { Info } from "lucide-react";
import { useId, type ReactNode } from "react";

// Same as FAKE_MODEL in core: the model name saved when FakeProvider answered.
// Repeated here because the web app only imports types from core.
export const FAKE_MODEL = "fake";

/** Saved sample answers look like real results, so say they aren't. `children` is the tooltip. */
export function DemoDataBadge({ children }: { children: ReactNode }) {
  const tipId = useId();
  return (
    <span className="group relative inline-flex">
      <span
        tabIndex={0}
        aria-describedby={tipId}
        className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium tracking-normal text-accent-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <Info className="h-3.5 w-3.5" strokeWidth={2} />
        Demo data
      </span>
      <span
        id={tipId}
        role="tooltip"
        className="pointer-events-none absolute top-full left-0 z-10 mt-2 w-72 rounded-lg border border-accent bg-accent-soft px-3 py-2 text-xs leading-snug font-normal tracking-normal whitespace-normal text-accent-ink opacity-0 shadow-md transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
      >
        {children}
      </span>
    </span>
  );
}
