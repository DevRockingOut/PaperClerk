import { Info, ListChecks, Maximize2, Minimize2, TextCursorInput } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useUseCases } from "../api/hooks";
import type { FieldSpec, Severity, UseCaseInfo } from "../api/types";
import { ErrorMessage } from "../components/ErrorMessage";
import { Card, PageHeader, Spinner } from "../components/ui";
import { formatPercent } from "../lib/format";

export function UseCasesPage() {
  const useCases = useUseCases();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Document types"
        subtitle={
          <>
            One config file per document type in <code className="text-ink">usecases/</code>.
            Read-only.
          </>
        }
      />
      <SeverityLegend />
      {useCases.error && <ErrorMessage error={useCases.error} />}
      {useCases.isPending && <Spinner />}
      <div className="grid items-start gap-5 xl:grid-cols-2">
        {useCases.data?.map((useCase) => (
          <UseCaseCard key={useCase.name} useCase={useCase} />
        ))}
      </div>
    </div>
  );
}

function SectionTitle({ icon: Icon, children }: { icon: typeof ListChecks; children: string }) {
  return (
    <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold tracking-[0.1em] text-accent-ink uppercase">
      <Icon className="h-3.5 w-3.5" />
      {children}
    </h3>
  );
}

// Same as PENALTY_WARNING in core (PLAN.md: −0.10 per failed warning).
// Repeated here because the web app only imports types from core.
const WARNING_PENALTY = 0.1;

const KIND_LABELS: Record<FieldSpec["kind"], string> = {
  text: "Text",
  number: "Number",
  date: "Date",
  items: "List",
};

// One height for field and rule rows so the two columns line up row for row
// (a rule that wraps onto two lines still grows its own row).
const ROW = "flex min-h-11 items-center py-1.5";

/** Says what a failure does, which is all a reader needs from the severity. */
const SEVERITY_LABELS: Record<Severity, string> = {
  error: "Must pass",
  warning: `−${formatPercent(WARNING_PENALTY)}`,
};

/** True when the element's content is taller than the element itself. */
function useOverflows(ref: RefObject<HTMLElement | null>): boolean {
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      setOverflows(element.scrollHeight > element.clientHeight + 1);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => {
      observer.disconnect();
    };
  }, [ref]);
  return overflows;
}

function UseCaseCard({ useCase }: { useCase: UseCaseInfo }) {
  const [expanded, setExpanded] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const clipped = useOverflows(body) && !expanded;
  const ExpandIcon = expanded ? Minimize2 : Maximize2;

  return (
    <Card
      // Collapsed, the card fits the viewport below the page header and legend
      // (main padding + header + legend ≈ 14.5rem), so both cards are visible at once.
      className={`flex flex-col ${expanded ? "" : "max-h-[calc(100dvh-14.5rem)]"}`}
      title={<span className="text-lg">{useCase.name}</span>}
      actions={
        <div className="flex items-center gap-4">
          <span className="rounded-full bg-well px-2.5 py-0.5 text-xs font-medium text-muted">
            Auto-approve at ≥ {formatPercent(useCase.autoApproveAbove)}
          </span>
          {(clipped || expanded) && (
            <button
              type="button"
              onClick={() => {
                setExpanded(!expanded);
              }}
              aria-expanded={expanded}
              aria-label={expanded ? "Show less" : "Show all fields and rules"}
              title={expanded ? "Show less" : "Show all fields and rules"}
              className="cursor-pointer rounded-lg p-1.5 text-muted hover:bg-well hover:text-ink"
            >
              <ExpandIcon className="h-4 w-4" />
            </button>
          )}
        </div>
      }
    >
      {/* A mouse shortcut: the header button is the keyboard-accessible control. */}
      <div
        ref={body}
        onClick={() => {
          if (clipped) setExpanded(true);
        }}
        className={`relative min-h-0 flex-1 overflow-hidden ${clipped ? "cursor-pointer" : ""}`}
      >
        <div className="grid gap-8 p-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <section>
            <SectionTitle icon={TextCursorInput}>Fields</SectionTitle>
            <ul className="divide-y divide-line text-sm">
              {useCase.fields.map((field) => (
                <FieldItem key={field.name} field={field} />
              ))}
            </ul>
          </section>
          <section>
            <SectionTitle icon={ListChecks}>Rules</SectionTitle>
            <ul className="divide-y divide-line text-sm">
              {useCase.rules.map((rule) => (
                // The id stays available on hover for whoever edits the config.
                <li key={rule.id} title={rule.id} className={`${ROW} gap-3`}>
                  <SeverityPill severity={rule.severity} />
                  <span className="leading-snug">{rule.description}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
        {clipped && (
          // Fades the cut-off rows so it's clear there is more below.
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 rounded-b-xl bg-linear-to-t from-surface to-transparent" />
        )}
      </div>
    </Card>
  );
}

/** Shown once above the cards: the same two levels apply to every document type. */
function SeverityLegend() {
  // A quiet strip: boxed so it reads as a key to the cards, but on the muted
  // well color and small text so the cards stay the focus.
  return (
    <section
      aria-label="How rules work"
      className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-xl border border-line bg-well/60 px-4 py-2.5 text-sm text-muted"
    >
      <h2 className="flex items-center gap-2 text-xs font-semibold tracking-[0.1em] text-ink uppercase">
        <Info className="h-3.5 w-3.5 text-accent-ink" />
        How rules work
      </h2>
      <dl className="flex flex-wrap gap-x-8 gap-y-2">
        <div className="flex items-center gap-2">
          <dt>
            <SeverityPill severity="error" />
          </dt>
          <dd>If the rule fails, the document is marked Failed.</dd>
        </div>
        <div className="flex items-center gap-2">
          <dt>
            <SeverityPill severity="warning" />
          </dt>
          <dd>
            If the rule fails, the confidence score drops by {String(WARNING_PENALTY * 100)} points.
          </dd>
        </div>
      </dl>
    </section>
  );
}

function SeverityPill({ severity }: { severity: Severity }) {
  return (
    <span
      className={`inline-block w-[4.5rem] shrink-0 rounded-full py-0.5 text-center text-[11px] font-medium ${
        severity === "error" ? "bg-red-100 text-red-800" : "bg-accent-soft text-accent-ink"
      }`}
    >
      {SEVERITY_LABELS[severity]}
    </span>
  );
}

function FieldItem({ field }: { field: FieldSpec }) {
  return (
    <li>
      <FieldRow label={field.label} kind={field.kind}>
        {field.warnIfMissing && (
          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] whitespace-nowrap text-accent-ink">
            Warns if missing
          </span>
        )}
      </FieldRow>
      {field.kind === "items" && (
        <ul className="ml-1 border-l-2 border-line pl-3">
          {field.itemFields.map((item) => (
            <li key={item.name}>
              <FieldRow label={item.label} kind={item.kind} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function FieldRow({
  label,
  kind,
  children,
}: {
  label: string;
  kind: FieldSpec["kind"];
  children?: ReactNode;
}) {
  return (
    <div className={`${ROW} gap-2`}>
      <span className="whitespace-nowrap">{label}</span>
      {children}
      <span className="ml-auto text-xs text-subtle">{KIND_LABELS[kind]}</span>
    </div>
  );
}
