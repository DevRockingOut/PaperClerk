import {
  ArrowLeft,
  Check,
  CircleCheck,
  CircleX,
  FileText,
  PencilLine,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { useDocument, useReview, useUseCases } from "../api/hooks";
import type {
  DocumentDetail,
  DocumentStatus,
  Extraction,
  FieldSpec,
  UseCaseInfo,
} from "../api/types";
import { ConfidenceInfo } from "../components/ConfidenceInfo";
import { DemoDataBadge, FAKE_MODEL } from "../components/DemoDataBadge";
import { ErrorMessage } from "../components/ErrorMessage";
import { ExportButton, isExportable } from "../components/ExportButton";
import { STATUS_TONES, StatusBadge } from "../components/StatusBadge";
import { Button, Card, Facts, Spinner } from "../components/ui";
import { formatDateTime, formatMs, formatPercent, formatUsd } from "../lib/format";
import {
  cellPath,
  changedFields,
  citedLines,
  fieldIssues,
  parseFormValues,
  plainValues,
  rowPath,
  toFormValues,
  type FieldPath,
  type FormValues,
  type ItemRow,
} from "../lib/review-form";

const REVIEWABLE = new Set(["auto_approved", "needs_review", "failed"]);

const INPUT =
  "rounded-lg border bg-white px-2.5 py-1.5 focus:ring-2 focus:ring-accent/50 focus:outline-none disabled:bg-sidebar disabled:text-muted";

export function ReviewPage() {
  const { id = "" } = useParams();
  const detail = useDocument(id);
  const useCases = useUseCases();

  const error = detail.error ?? useCases.error;
  if (error) return <ErrorMessage error={error} />;
  if (!detail.data || !useCases.data) return <Spinner />;

  const { document } = detail.data;
  const useCase = useCases.data.find((u) => u.name === document.useCase);
  if (!useCase) return <ErrorMessage error={`Unknown document type "${document.useCase}"`} />;

  // Keyed by status so the form restarts from the saved values after a review.
  return <ReviewView key={`${id}:${document.status}`} detail={detail.data} useCase={useCase} />;
}

function ReviewView({ detail, useCase }: { detail: DocumentDetail; useCase: UseCaseInfo }) {
  const { document, lines, extraction, review } = detail;
  const extracted = plainValues(extraction?.fields ?? {});
  const [form, setForm] = useState<FormValues>(() =>
    toFormValues(useCase.fields, review?.fields ?? extracted),
  );
  const [selected, setSelected] = useState<FieldPath | null>(null);
  const reviewMutation = useReview(document.id);

  const editable = REVIEWABLE.has(document.status);
  const issues = fieldIssues(extraction, useCase.fields);
  const { values, errors } = parseFormValues(useCase.fields, form);
  const changes = changedFields(extracted, values);
  const dirty = Object.keys(changes).length > 0;
  const highlighted = selected && extraction ? citedLines(extraction.fields, selected) : [];

  return (
    <div className="space-y-6">
      {/* No panel: the header sits on the page; checks live in the fields card,
          next to the values they're about. */}
      <header className="space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-accent-ink"
        >
          <ArrowLeft className="h-4 w-4" />
          Inbox
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-6">
          <div className="min-w-0">
            {/* Top-aligned: the icon lines up with the filename, not the middle of the three lines. */}
            <div className="mt-3 flex min-w-0 items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-well text-muted">
                <FileText className="h-6 w-6" strokeWidth={1.75} />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="truncate text-[28px] leading-tight font-semibold tracking-tight">
                    {document.filename}
                  </h1>
                  <StatusBadge status={document.status} />
                  {extraction?.model === FAKE_MODEL && (
                    <DemoDataBadge>
                      No API key was set, so this document was read from a saved sample answer, not
                      by a live AI model.
                    </DemoDataBadge>
                  )}
                </div>
                <p className="text-sm text-muted">
                  Read as <span className="font-medium text-ink">{document.useCase}</span>
                </p>
                {/* Its own line under the title, so the confidence keeps the space to its right. */}
                <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-subtle">
                  <span className="flex items-center gap-1.5">
                    <Upload className="h-3.5 w-3.5" />
                    Uploaded {formatDateTime(document.createdAt)}
                  </span>
                  {review && (
                    <span className="flex items-center gap-1.5">
                      {review.action === "approve" ? (
                        <CircleCheck className="h-3.5 w-3.5" />
                      ) : (
                        <CircleX className="h-3.5 w-3.5" />
                      )}
                      {review.action === "approve" ? "Approved" : "Rejected"}{" "}
                      {formatDateTime(review.createdAt)}
                    </span>
                  )}
                </p>
              </div>
            </div>
          </div>
          <ConfidenceMeter
            confidence={document.confidence}
            threshold={useCase.autoApproveAbove}
            status={document.status}
          />
        </div>
        {/* Same columns as the panels below, so the box is exactly as wide as Document lines. */}
        {extraction && (
          <div className="grid gap-5 pt-2 lg:grid-cols-2">
            <Facts facts={extractionFacts(extraction)} className="justify-between" />
          </div>
        )}
      </header>
      {document.status === "processing" && (
        <Spinner>Extracting… this page updates by itself.</Spinner>
      )}
      {document.status === "failed" && !extraction && (
        <ErrorMessage
          error={`Processing failed to extract the information from the document${document.error ? `: ${document.error}` : ""}.\nFill the fields by hand, or reject.`}
        />
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <DocumentLines lines={lines} highlighted={highlighted} />
        <Card
          title="Extracted fields"
          actions={
            <div className="flex items-center gap-4">
              {extraction && <ChecksSummary extraction={extraction} />}
              {isExportable(document.status) && (
                <>
                  {extraction && <span aria-hidden className="h-5 w-px bg-line" />}
                  <ExportButton useCase={document.useCase} ids={[document.id]}>
                    Export CSV
                  </ExportButton>
                </>
              )}
            </div>
          }
          className="self-start"
        >
          {extraction && <FailedChecks extraction={extraction} />}
          <div className="space-y-4 p-4">
            <FieldsForm
              fields={useCase.fields}
              form={form}
              setForm={setForm}
              extraction={extraction}
              issues={issues}
              errors={errors}
              onSelect={setSelected}
              disabled={!editable || reviewMutation.isPending}
            />
            {editable && (
              <div className="flex flex-wrap gap-2 border-t border-line pt-4">
                <Button
                  variant="primary"
                  icon={Check}
                  disabled={dirty || reviewMutation.isPending}
                  title={dirty ? "You changed fields: use Fix and approve" : undefined}
                  onClick={() => {
                    reviewMutation.mutate({ action: "approve" });
                  }}
                >
                  Approve
                </Button>
                <Button
                  icon={PencilLine}
                  disabled={!dirty || errors.size > 0 || reviewMutation.isPending}
                  onClick={() => {
                    reviewMutation.mutate({ action: "approve", fields: changes });
                  }}
                >
                  Fix and approve
                </Button>
                <Button
                  variant="danger"
                  icon={X}
                  className="ml-auto"
                  disabled={reviewMutation.isPending}
                  onClick={() => {
                    reviewMutation.mutate({ action: "reject" });
                  }}
                >
                  Reject
                </Button>
              </div>
            )}
            {reviewMutation.error && <ErrorMessage error={reviewMutation.error} />}
          </div>
        </Card>
      </div>
    </div>
  );
}

const RING_RADIUS = 28;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/**
 * The score as a ring with the percentage inside, and a dot on the ring at the
 * use case's auto-approve threshold, so "how far from auto-approval" reads at a glance.
 */
function ConfidenceMeter({
  confidence,
  threshold,
  status,
}: {
  confidence: number | null;
  threshold: number;
  status: DocumentStatus;
}) {
  // Same colors as the status badge beside the filename.
  const tone = STATUS_TONES[status];
  // SVG angles start at 3 o'clock; the ring is rotated to start at 12.
  const angle = threshold * 2 * Math.PI;
  const center = RING_RADIUS + 6;

  return (
    <div className="flex items-center gap-4">
      <div className="relative h-[68px] w-[68px] shrink-0">
        <svg viewBox={`0 0 ${String(center * 2)} ${String(center * 2)}`} className="-rotate-90">
          <circle
            cx={center}
            cy={center}
            r={RING_RADIUS}
            fill="none"
            strokeWidth="6"
            className={tone.track}
          />
          <circle
            cx={center}
            cy={center}
            r={RING_RADIUS}
            fill="none"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={RING_LENGTH}
            strokeDashoffset={RING_LENGTH * (1 - (confidence ?? 0))}
            className={tone.stroke}
          />
          <circle
            cx={center + RING_RADIUS * Math.cos(angle)}
            cy={center + RING_RADIUS * Math.sin(angle)}
            r="2.5"
            className="fill-ink/50"
          />
        </svg>
        <span
          className={`absolute inset-0 flex items-center justify-center text-[17px] font-semibold tabular-nums ${tone.text}`}
        >
          {formatPercent(confidence)}
        </span>
      </div>
      {/* The score comes from the checks, not from the model's opinion of itself. */}
      <div className="leading-snug">
        <div className="flex items-center gap-1.5 font-medium">
          Confidence score
          <ConfidenceInfo />
        </div>
        <div className="text-sm text-muted">How safe it is to approve without review</div>
        <div className="mt-0.5 text-xs text-subtle">
          Auto-approves at {formatPercent(threshold)} if every extracted value is verified
        </div>
      </div>
    </div>
  );
}

/** How the extraction ran, as labelled values instead of one dense line. */
function extractionFacts(extraction: Extraction): { label: string; value: string }[] {
  const { model, promptVersion, usage, latencyMs, attempts } = extraction;
  return [
    { label: "Model", value: model },
    { label: "Prompt", value: promptVersion },
    { label: "Time", value: formatMs(latencyMs) },
    { label: "Cost", value: formatUsd(usage.costUsd) },
    {
      label: "Tokens in / out",
      value: `${usage.inputTokens.toLocaleString()} / ${usage.outputTokens.toLocaleString()}`,
    },
    { label: "Attempts", value: String(attempts) },
  ];
}

/** Compact counts for the fields card's header. */
function ChecksSummary({ extraction }: { extraction: Extraction }) {
  const passed = extraction.checks.filter((check) => check.pass).length;
  const citationProblems = extraction.citationIssues.length;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
      <span className="flex items-center gap-1.5 text-muted">
        <CircleCheck className="h-3.5 w-3.5 text-green-600" />
        <span>
          <span className="font-semibold text-ink">
            {passed}/{extraction.checks.length}
          </span>{" "}
          checks passed
        </span>
      </span>
      {citationProblems > 0 && (
        // "Citation" is jargon; say what it means for the person reviewing.
        <span
          className="flex cursor-help items-center gap-1.5 text-muted"
          title="The value couldn't be found on the document line it came from. These fields are highlighted in amber."
        >
          <TriangleAlert className="h-3.5 w-3.5 text-accent" />
          <span>
            <span className="font-semibold text-ink">{citationProblems}</span> unverified value
            {citationProblems === 1 ? "" : "s"}
          </span>
        </span>
      )}
    </div>
  );
}

/** One full-width strip per failed check, at the top of the fields card. */
function FailedChecks({ extraction }: { extraction: Extraction }) {
  const failed = extraction.checks.filter((check) => !check.pass);
  if (failed.length === 0) return null;
  return (
    <ul className="divide-y divide-white/60 border-b border-line text-sm">
      {failed.map((check) => {
        const isError = check.severity === "error";
        const Icon = isError ? CircleX : TriangleAlert;
        return (
          <li
            key={check.id}
            className={`flex items-center gap-2.5 px-5 py-2.5 ${
              isError ? "bg-red-100 text-red-800" : "bg-accent-soft text-accent-ink"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="font-semibold">{isError ? "Error" : "Warning"}</span>
            {/* As written: details often start with a field name ("poNumber is…"). */}
            {/* No rule id here: it's for developers; the Document types page lists them. */}
            <span className="min-w-0 flex-1">{check.detail}</span>
          </li>
        );
      })}
    </ul>
  );
}

function DocumentLines({ lines, highlighted }: { lines: string[]; highlighted: number[] }) {
  const first = highlighted[0];
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const container = list.current;
    const line = first === undefined ? null : container?.children[first - 1];
    if (!container || !(line instanceof HTMLElement)) return;
    // Scroll only this panel: scrollIntoView would also move the page under the
    // field being edited.
    const top = line.offsetTop - container.clientHeight / 2 + line.clientHeight / 2;
    container.scrollTo({ top, behavior: "smooth" });
  }, [first]);

  // Side by side (lg), the wrapper stretches to the row, whose height comes from
  // the fields card alone because this card is taken out of the flow. The card
  // then grows with its lines up to that height and scrolls beyond it.
  return (
    <div className="relative">
      <Card
        title="Document lines"
        actions={<span className="text-xs text-subtle">{lines.length} lines</span>}
        className="flex flex-col overflow-hidden lg:absolute lg:inset-x-0 lg:top-0 lg:max-h-full"
      >
        <ol
          ref={list}
          className="relative max-h-[75vh] min-h-0 flex-1 overflow-auto text-[13px] lg:max-h-none"
        >
          {lines.map((line, index) => {
            const number = index + 1;
            const isHighlighted = highlighted.includes(number);
            return (
              <li
                key={number}
                className={`grid grid-cols-[3.25rem_1fr] transition-colors ${
                  isHighlighted ? "bg-accent-soft" : "hover:bg-well/50"
                }`}
              >
                {/* Gutter: the numbers fields cite, so they stay easy to scan. */}
                <span
                  className={`border-r py-1 pr-3 text-right font-mono text-xs leading-6 tabular-nums select-none ${
                    isHighlighted
                      ? "border-accent bg-accent/25 font-semibold text-accent-ink"
                      : "border-line bg-sidebar text-subtle"
                  }`}
                >
                  {number}
                </span>
                <span
                  className={`px-4 py-1 leading-6 break-words whitespace-pre-wrap ${
                    isHighlighted ? "font-medium" : ""
                  }`}
                >
                  {line}
                </span>
              </li>
            );
          })}
        </ol>
      </Card>
    </div>
  );
}

interface FieldsFormProps {
  fields: FieldSpec[];
  form: FormValues;
  setForm: (update: (form: FormValues) => FormValues) => void;
  extraction: Extraction | null;
  issues: Map<FieldPath, string[]>;
  errors: Map<FieldPath, string>;
  onSelect: (path: FieldPath) => void;
  disabled: boolean;
}

function FieldsForm(props: FieldsFormProps) {
  const { fields, form, setForm } = props;

  const setScalar = (name: string, value: string) => {
    setForm((current) => ({ ...current, [name]: value }));
  };
  const setCell = (name: string, index: number, itemField: string, value: string) => {
    setForm((current) => {
      const rows = current[name];
      if (!Array.isArray(rows)) return current;
      const updated: ItemRow[] = rows.map((row, i) =>
        i === index ? { ...row, [itemField]: value } : row,
      );
      return { ...current, [name]: updated };
    });
  };

  return (
    <div className="space-y-1.5">
      {fields.map((field) => {
        const value = form[field.name];
        return field.kind === "items" ? (
          <ItemsField
            key={field.name}
            field={field}
            rows={Array.isArray(value) ? value : []}
            onChange={setCell}
            {...props}
          />
        ) : (
          <ScalarField
            key={field.name}
            field={field}
            value={typeof value === "string" ? value : ""}
            onChange={setScalar}
            {...props}
          />
        );
      })}
    </div>
  );
}

function lineLabel(lines: number[]): string {
  return lines.length === 0 ? "no line" : lines.map((n) => `L${String(n)}`).join(", ");
}

function ScalarField({
  field,
  value,
  onChange,
  extraction,
  issues,
  errors,
  onSelect,
  disabled,
}: FieldsFormProps & {
  field: FieldSpec;
  value: string;
  onChange: (name: string, value: string) => void;
}) {
  const path = field.name;
  const messages = issues.get(path) ?? [];
  const error = errors.get(path);
  const lines = extraction ? citedLines(extraction.fields, path) : [];
  const flagged = messages.length > 0;

  return (
    <div
      className={`rounded-lg border px-2.5 py-2 ${
        flagged ? "border-accent bg-accent-soft/50" : "border-transparent"
      }`}
    >
      <label className="flex items-center gap-3 text-sm">
        <span className="w-32 shrink-0 font-medium">{field.label}</span>
        <input
          type={field.kind === "date" ? "date" : "text"}
          inputMode={field.kind === "number" ? "decimal" : undefined}
          value={value}
          disabled={disabled}
          onFocus={() => {
            onSelect(path);
          }}
          onChange={(event) => {
            onChange(field.name, event.target.value);
          }}
          className={`min-w-0 flex-1 ${INPUT} ${error ? "border-red-400" : "border-line-strong"}`}
        />
        <button
          type="button"
          onClick={() => {
            onSelect(path);
          }}
          className="w-14 shrink-0 text-right text-xs text-subtle hover:text-accent-ink"
        >
          {lineLabel(lines)}
        </button>
      </label>
      {error && <p className="mt-1 ml-35 text-xs text-red-700">{error}</p>}
      {messages.map((message) => (
        <p key={message} className="mt-1 ml-35 text-xs text-accent-ink">
          {message}
        </p>
      ))}
    </div>
  );
}

const ITEM_COLUMN: Record<"text" | "number" | "date", string> = {
  text: "minmax(8rem,1fr)",
  number: "5.5rem",
  date: "9.5rem",
};

function ItemsField({
  field,
  rows,
  onChange,
  extraction,
  issues,
  errors,
  onSelect,
  disabled,
}: FieldsFormProps & {
  field: Extract<FieldSpec, { kind: "items" }>;
  rows: ItemRow[];
  onChange: (name: string, index: number, itemField: string, value: string) => void;
}) {
  // The table's own problems, then each cell's, so cell problems aren't only in tooltips.
  const messages = [...issues.entries()]
    .filter(([path]) => path === field.name || path.startsWith(`${field.name}[`))
    .flatMap(([, list]) => list);

  return (
    <div
      className={`rounded-lg border px-2.5 py-2 ${
        messages.length > 0 ? "border-accent bg-accent-soft/50" : "border-transparent"
      }`}
    >
      <div className="mb-[13px] text-sm font-medium">{field.label}</div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">No items extracted.</p>
      ) : (
        <div
          role="table"
          className="grid items-center gap-x-3 gap-y-2 text-sm"
          // Numbers and dates get fixed widths sized to their content so the
          // text columns (descriptions) take all the remaining room. The last
          // column must equal ScalarField's line-label width (w-14) so the
          // table's right edge lines up with the inputs above and below.
          style={{
            gridTemplateColumns: `${field.itemFields.map((item) => ITEM_COLUMN[item.kind]).join(" ")} 3.5rem`,
          }}
        >
          {field.itemFields.map((item) => (
            <div
              key={item.name}
              role="columnheader"
              className={`truncate px-2 text-xs text-muted ${item.kind === "number" ? "text-right" : ""}`}
            >
              {item.label}
            </div>
          ))}
          <div role="columnheader" />
          {rows.map((row, index) => {
            const itemPath = rowPath(field.name, index);
            const rowLines = extraction ? citedLines(extraction.fields, itemPath) : [];
            return (
              <Fragment key={index}>
                {field.itemFields.map((item) => {
                  const path = cellPath(field.name, index, item.name);
                  const cellMessages = issues.get(path) ?? [];
                  const error = errors.get(path);
                  return (
                    <input
                      key={item.name}
                      aria-label={`${field.label} ${String(index + 1)} ${item.label}`}
                      type={item.kind === "date" ? "date" : "text"}
                      inputMode={item.kind === "number" ? "decimal" : undefined}
                      value={row[item.name] ?? ""}
                      disabled={disabled}
                      title={[...cellMessages, error ?? ""].filter(Boolean).join("\n") || undefined}
                      onFocus={() => {
                        onSelect(path);
                      }}
                      onChange={(event) => {
                        onChange(field.name, index, item.name, event.target.value);
                      }}
                      className={`w-full min-w-0 ${INPUT} px-2 ${
                        item.kind === "number" ? "text-right tabular-nums" : ""
                      } ${
                        error
                          ? "border-red-400"
                          : cellMessages.length > 0
                            ? "border-accent bg-accent-soft/40"
                            : "border-line-strong"
                      }`}
                    />
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    onSelect(itemPath);
                  }}
                  className="text-right text-xs text-subtle hover:text-accent-ink"
                >
                  {lineLabel(rowLines)}
                </button>
              </Fragment>
            );
          })}
        </div>
      )}
      {messages.map((message) => (
        <p key={message} className="mt-1 text-xs text-accent-ink">
          {message}
        </p>
      ))}
    </div>
  );
}
