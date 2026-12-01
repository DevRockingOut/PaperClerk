import { useState } from "react";
import { useEvals, useUseCases } from "../api/hooks";
import type { EvalRun, Ratio } from "../api/types";
import { ErrorMessage } from "../components/ErrorMessage";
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
  const fieldOrder = useCases.data?.find((u) => u.name === useCase)?.fields.map((f) => f.name);

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-xl font-semibold">Quality</h1>
          <p className="mt-1 text-sm text-slate-500">
            Results of <code>pnpm eval --usecase {useCase ?? "<name>"}</code> on labelled documents.
          </p>
        </div>
        <select
          aria-label="Use case"
          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
          value={useCase ?? ""}
          onChange={(event) => {
            setChosen(event.target.value);
          }}
        >
          {useCases.data?.map(({ name }) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>
      {useCases.error && <ErrorMessage error={useCases.error} />}
      {evals.error && <ErrorMessage error={evals.error} />}
      {evals.isPending && <p className="text-sm text-slate-500">Loading…</p>}
      {evals.data?.length === 0 && (
        <p className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-500">
          No eval runs yet. Run <code>pnpm eval --usecase {useCase}</code> to create one.
        </p>
      )}
      {latest && <LatestRun latest={latest} previous={previous} fieldOrder={fieldOrder ?? []} />}
    </div>
  );
}

interface RunsProps {
  latest: EvalRun;
  previous: EvalRun | undefined;
  /** The use case's field order; jsonb doesn't keep the saved key order. */
  fieldOrder: string[];
}

function LatestRun({ latest, previous, fieldOrder }: RunsProps) {
  const now = latest.summary;
  const before = previous?.summary;
  const precision = now.autoApprovePrecision.rate;

  return (
    <>
      <p className="text-sm text-slate-600">
        Latest run: <strong>{latest.model}</strong> · prompt {latest.promptVersion} ·{" "}
        {now.documents} documents · {formatDateTime(latest.createdAt)}
      </p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Overall accuracy" now={now.overallAccuracy} before={before?.overallAccuracy} />
        <Stat
          label="All fields correct"
          now={now.allFieldsCorrect}
          before={before?.allFieldsCorrect}
        />
        <Stat label="Auto-approve rate" now={now.autoApproved} before={before?.autoApproved} />
        <Stat
          label={`Auto-approve precision (target ${formatPercent(PRECISION_TARGET)})`}
          now={now.autoApprovePrecision}
          before={before?.autoApprovePrecision}
          warn={precision !== null && precision < PRECISION_TARGET}
        />
        <Stat label="Expected route matched" now={now.routeMatched} before={before?.routeMatched} />
        <Tile label="Cost per document" value={formatUsd(now.costPerDocumentUsd)} />
        <Tile label="Median time (p50)" value={formatMs(now.p50Ms)} />
        <Tile label="p95 time" value={formatMs(now.p95Ms)} />
      </div>
      <FieldAccuracyChart latest={latest} previous={previous} fieldOrder={fieldOrder} />
    </>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function Stat({
  label,
  now,
  before,
  warn = false,
}: {
  label: string;
  now: Ratio;
  before: Ratio | undefined;
  warn?: boolean;
}) {
  const count = `${String(now.count)} / ${String(now.total)}`;
  const change =
    before?.rate != null && now.rate !== null
      ? ` · ${now.rate >= before.rate ? "+" : ""}${((now.rate - before.rate) * 100).toFixed(1)} pts`
      : "";
  return (
    <div
      className={`rounded-lg border p-4 ${warn ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`}
    >
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{formatPercent(now.rate, 1)}</div>
      <div className="mt-1 text-xs text-slate-500">
        {count}
        {change}
      </div>
    </div>
  );
}

const BAR_COLORS = { previous: "bg-slate-300", latest: "bg-blue-600" };

/** Fields the use case no longer lists go last. */
function rank(order: string[], field: string): number {
  const index = order.indexOf(field);
  return index === -1 ? order.length : index;
}

function FieldAccuracyChart({ latest, previous, fieldOrder }: RunsProps) {
  const fields = Object.keys(latest.summary.fieldAccuracy).sort(
    (a, b) => rank(fieldOrder, a) - rank(fieldOrder, b),
  );
  const rows = [
    ...fields.map((field) => ({
      label: field,
      latest: latest.summary.fieldAccuracy[field]?.rate ?? null,
      previous: previous?.summary.fieldAccuracy[field]?.rate ?? null,
    })),
    {
      label: "All fields",
      latest: latest.summary.overallAccuracy.rate,
      previous: previous?.summary.overallAccuracy.rate ?? null,
    },
  ];

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <header className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Accuracy per field</h2>
        <div className="flex gap-4 text-xs text-slate-600">
          {previous && (
            <Legend
              color={BAR_COLORS.previous}
              label={`Previous: ${previous.model}, ${formatDateTime(previous.createdAt)}`}
            />
          )}
          <Legend
            color={BAR_COLORS.latest}
            label={`Latest: ${latest.model}, ${formatDateTime(latest.createdAt)}`}
          />
        </div>
      </header>
      <div className="space-y-2">
        {rows.map((row) => (
          <div key={row.label} className="grid grid-cols-[9rem_1fr] items-center gap-3 text-sm">
            <code className="truncate text-slate-700">{row.label}</code>
            <div className="space-y-1">
              {previous && <Bar rate={row.previous} color={BAR_COLORS.previous} />}
              <Bar rate={row.latest} color={BAR_COLORS.latest} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Bar({ rate, color }: { rate: number | null; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-3 flex-1 rounded-sm bg-slate-100">
        <div
          className={`h-3 rounded-sm ${color}`}
          style={{ width: `${String((rate ?? 0) * 100)}%` }}
        />
      </div>
      <span className="w-12 text-right text-xs tabular-nums text-slate-600">
        {formatPercent(rate)}
      </span>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`inline-block h-2.5 w-2.5 rounded-sm ${color}`} />
      {label}
    </span>
  );
}
