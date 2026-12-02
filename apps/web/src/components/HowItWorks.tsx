import {
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Download,
  FileUp,
  ScanSearch,
  X,
  type LucideIcon,
} from "lucide-react";
import { useRef, useState } from "react";

// Explains the pipeline to a first-time visitor.
const STEPS: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: FileUp,
    title: "Upload",
    text: "Choose a document type, then upload your file.",
  },
  {
    icon: ScanSearch,
    title: "Extract and check",
    text: "AI extracts the fields and checks them against your document type rules.",
  },
  {
    icon: BadgeCheck,
    title: "Approve",
    text: "Documents with a high confidence score are approved automatically. The rest wait for your review.",
  },
  {
    icon: Download,
    title: "Export",
    text: "Download approved documents as a CSV for your spreadsheet or accounting tool.",
  },
];

const ARROW =
  "flex h-9 w-9 items-center justify-center rounded-full border border-line-strong bg-surface text-ink hover:bg-well disabled:cursor-not-allowed disabled:opacity-40";

/** A help button that opens the four steps as slides in a modal. */
export function HowItWorks() {
  // The native <dialog> gives focus trapping, Escape to close and a backdrop for free.
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const step = STEPS[index];
  const isFirst = index === 0;
  const isLast = index === STEPS.length - 1;

  function open() {
    setIndex(0);
    dialog.current?.showModal();
  }

  function close() {
    dialog.current?.close();
  }

  function go(next: number) {
    setIndex(Math.min(STEPS.length - 1, Math.max(0, next)));
  }

  if (!step) return null;
  const Icon = step.icon;

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-accent bg-accent-soft px-3 py-1.5 text-sm font-medium text-accent-ink shadow-xs transition-colors hover:bg-accent/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <CircleHelp className="h-4 w-4" strokeWidth={2} />
        How it works
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="how-it-works-title"
        onClick={(event) => {
          // A click on the dialog element itself, not its content, is a click on the backdrop.
          if (event.target === event.currentTarget) close();
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") go(index - 1);
          if (event.key === "ArrowRight") go(index + 1);
        }}
        // Preflight zeroes margins, which would undo the browser's centering of a modal dialog.
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-ink/40"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 id="how-it-works-title" className="font-semibold">
            How it works
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="rounded-md p-1 text-muted hover:bg-well hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex min-h-52 flex-col items-center px-8 pt-8 pb-4 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
            <Icon className="h-6 w-6" strokeWidth={1.75} />
          </span>
          <p className="mt-4 text-lg font-semibold">
            <span className="text-accent-ink tabular-nums">{index + 1}.</span> {step.title}
          </p>
          <p className="mt-1 text-sm text-muted">{step.text}</p>
        </div>
        <div className="flex items-center justify-between px-5 pb-5">
          <button
            type="button"
            onClick={() => {
              go(index - 1);
            }}
            disabled={isFirst}
            aria-label="Previous step"
            className={ARROW}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="flex items-center gap-2">
            {STEPS.map((s, i) => (
              <button
                key={s.title}
                type="button"
                onClick={() => {
                  go(i);
                }}
                aria-label={`Step ${String(i + 1)}: ${s.title}`}
                aria-current={i === index ? "step" : undefined}
                className={`h-2 w-2 rounded-full transition-colors ${
                  i === index ? "bg-accent" : "bg-line-strong hover:bg-muted"
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              go(index + 1);
            }}
            disabled={isLast}
            aria-label="Next step"
            className={ARROW}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </dialog>
    </>
  );
}
