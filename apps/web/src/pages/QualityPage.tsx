import { ChartColumn, LayoutGrid } from "lucide-react";
import { useState } from "react";
import { useEvals, useUseCases } from "../api/hooks";
import type { EvalRun, FieldSpec, Ratio } from "../api/types";
import { DemoDataBadge, FAKE_MODEL } from "../components/DemoDataBadge";
import { ErrorMessage } from "../components/ErrorMessage";
import { Card, EmptyState, PageHeader, Select, Spinner } from "../components/ui";
import { formatDateTime, formatMs, formatPercent, formatUsd } from "../lib/format";

// Same target as AUTO_APPROVE_PRECISION_TARGET in core (PLAN.md: at least 98%).
// Repeated here because the web app only imports types from core.
const PRECISION_TARGET = 0.98;

export function QualityPage() {
  const useCases = useUseCases();
  const [chosen, setChosen] = useState<string>();
  const useCase = chosen ?? useCases.data?.[0]?.name;
  const evals = useEvals(useCase);
  const [latest, previous] = evals.data ?? [];
  const fields = useCases.data?.find((u) => u.name === useCase)?.fields;

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            Quality
            {latest?.model === FAKE_MODEL && (
              <DemoDataBadge>
                This run had no API key, so its results come from saved sample answers, not a live
                AI model.
              </DemoDataBadge>
            )}
          </span>
        }
        subtitle="Accuracy, cost and speed measured on labelled documents."
        actions={
          useCases.data && (
            <Select
              icon={LayoutGrid}
              label="Document type"
              value={useCase ?? ""}
              options={useCases.data.map((u) => u.name)}
              onChange={setChosen}
            />
          )
        }
      />
      {useCases.error && <ErrorMessage error={useCases.error} />}
      {evals.error && <ErrorMessage error={evals.error} />}
      {evals.isPending && <Spinner />}
      {evals.data?.length === 0 && (
        <Card>
          <EmptyState icon={ChartColumn} title="No eval runs yet">
            Run <code className="text-ink">pnpm eval --usecase {useCase}</code> to measure this
            document type.
          </EmptyState>
        </Card>
      )}
      {latest && <LatestRun latest={latest} previous={previous} fields={fields ?? []} />}
    </div>
  );
}

interface RunsProps {
  latest: EvalRun;
  previous: EvalRun | undefined;
  /** The document type's fields, for labels and order; jsonb doesn't keep the saved key order. */
  fields: FieldSpec[];
}

function LatestRun({ latest, previous, fields }: RunsProps) {
  const now = latest.summary;
  const before = previous?.summary;
  const precision = now.autoApprovePrecision.rate;

  return (
    <>
      <div className="space-y-6">
        <RunFacts run={latest} />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat
            label="Overall accuracy"
            now={now.overallAccuracy}
            before={before?.overallAccuracy}
          />
          <Stat
            label="All fields correct"
            now={now.allFieldsCorrect}
            before={before?.allFieldsCorrect}
          />
          <Stat label="Auto-approve rate" now={now.autoApproved} before={before?.autoApproved} />
          <Stat
            label="Auto-approve precision"
            note={`target ${formatPercent(PRECISION_TARGET)}`}
            now={now.autoApprovePrecision}
            before={before?.autoApprovePrecision}
            warn={precision !== null && precision < PRECISION_TARGET}
          />
          <Stat
            label="Expected route matched"
            now={now.routeMatched}
            before={before?.routeMatched}
          />
          <Tile label="Cost per document" value={formatUsd(now.costPerDocumentUsd)} />
          <Tile label="Median time (p50)" value={formatMs(now.p50Ms)} />
          <Tile label="p95 time" value={formatMs(now.p95Ms)} />
        </div>
      </div>
      <FieldAccuracyChart latest={latest} previous={previous} fields={fields} />
    </>
  );
}

/** What the numbers below were measured with, in the Review page's label/value style. */
function RunFacts({ run }: { run: EvalRun }) {
  const facts = [
    { label: "Model", value: run.model },
    { label: "Prompt", value: run.promptVersion },
    { label: "Documents", value: String(run.summary.documents) },
    { label: "Run on", value: formatDateTime(run.createdAt) },
  ];
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-3">
      {facts.map(({ label, value }) => (
        <div key={label}>
          <dt className="text-[11px] font-semibold tracking-[0.08em] text-subtle uppercase">
            {label}
          </dt>
          <dd className="mt-0.5 text-sm font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-4 py-3.5">
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-1 text-[22px] font-semibold tracking-tight tabular-nums">{value}</div>
    </div>
  );
}

function Stat({
  label,
  now,
  before,
  warn = false,
  note,
}: {
  label: string;
  now: Ratio;
  before: Ratio | undefined;
  warn?: boolean;
  /** Shown after the count, e.g. a target. */
  note?: string;
}) {
  const count = `${String(now.count)} / ${String(now.total)}`;
  const change =
    before?.rate != null && now.rate !== null
      ? ` · ${now.rate >= before.rate ? "+" : ""}${((now.rate - before.rate) * 100).toFixed(1)} pts`
      : "";
  return (
    <div
      className={`rounded-xl border px-4 py-3.5 ${warn ? "border-accent bg-accent-soft/60" : "border-line bg-surface"}`}
    >
      <div className={`text-sm ${warn ? "text-accent-ink" : "text-muted"}`}>{label}</div>
      <div className="mt-1 text-[22px] font-semibold tracking-tight tabular-nums">
        {formatPercent(now.rate, 1)}
      </div>
      <div className="mt-0.5 text-xs text-subtle">
        {count}
        {change}
        {note && ` · ${note}`}
      </div>
    </div>
  );
}

interface FieldRow {
  field: string;
  label: string;
  latest: Ratio;
  previous: number | null;
}

/**
 * Lowest accuracy first, so the fields that need work are read first; ties keep
 * the config order. Fields the document type no longer lists go last.
 */
function fieldRows(
  latest: EvalRun,
  previous: EvalRun | undefined,
  fields: FieldSpec[],
): FieldRow[] {
  const order = fields.map((f) => f.name);
  const rank = (field: string) => (order.includes(field) ? order.indexOf(field) : order.length);
  return Object.entries(latest.summary.fieldAccuracy)
    .map(([field, ratio]) => ({
      field,
      label: fields.find((f) => f.name === field)?.label ?? field,
      latest: ratio,
      previous: previous?.summary.fieldAccuracy[field]?.rate ?? null,
    }))
    .sort((a, b) => (a.latest.rate ?? 0) - (b.latest.rate ?? 0) || rank(a.field) - rank(b.field));
}

function FieldAccuracyChart({ latest, previous, fields }: RunsProps) {
  const rows = fieldRows(latest, previous, fields);
  const imperfect = rows.filter((row) => row.latest.rate !== 1).length;

  return (
    <Card
      title="Accuracy per field"
      actions={
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-4 rounded-full bg-accent" />
            Latest run
          </span>
          {previous && (
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-0.5 rounded-full bg-ink" />
              Previous run
            </span>
          )}
        </div>
      }
    >
      <div className="p-5">
        <p className="mb-4 text-sm text-muted">
          How often each field was extracted correctly across the {latest.summary.documents} test
          documents.{" "}
          <span className="font-medium text-ink">
            {imperfect === 0
              ? "Every field was always right."
              : `${String(imperfect)} ${imperfect === 1 ? "field" : "fields"} had mistakes, shown first.`}
          </span>
        </p>
        <ul className="space-y-1">
          {rows.map((row) => (
            <AccuracyRow key={row.field} row={row} />
          ))}
        </ul>
      </div>
    </Card>
  );
}

function AccuracyRow({ row }: { row: FieldRow }) {
  const { rate, count, total } = row.latest;
  const perfect = rate === 1;
  const wrong = total - count;
  const tooltip = [
    `${row.label}: ${String(count)} of ${String(total)} correct (${formatPercent(rate)})`,
    row.previous !== null ? `previous run ${formatPercent(row.previous)}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <li
      title={tooltip}
      className="grid grid-cols-[10rem_1fr_3.5rem_4.5rem] items-center gap-4 rounded-lg px-2 py-1.5 text-sm hover:bg-well/60"
    >
      <span className={`truncate ${perfect ? "text-muted" : "font-medium text-ink"}`}>
        {row.label}
      </span>
      <div className="relative h-2 rounded-full bg-well">
        <div
          // Perfect fields recede so the imperfect ones carry the eye.
          className={`h-2 rounded-full ${perfect ? "bg-accent/45" : "bg-accent"}`}
          style={{ width: `${String((rate ?? 0) * 100)}%` }}
        />
        {row.previous !== null && (
          <div
            className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full bg-ink"
            style={{ left: `${String(row.previous * 100)}%` }}
          />
        )}
      </div>
      <span
        className={`text-right tabular-nums ${perfect ? "text-muted" : "font-semibold text-ink"}`}
      >
        {formatPercent(rate)}
      </span>
      <span className={`text-xs tabular-nums ${perfect ? "text-subtle" : "text-accent-ink"}`}>
        {String(wrong)} wrong
      </span>
    </li>
  );
}
