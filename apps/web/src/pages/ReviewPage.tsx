import {
  ArrowDown,
  ArrowLeft,
  Check,
  ChevronRight,
  CircleCheck,
  CircleX,
  ExternalLink,
  FileText,
  PencilLine,
  TriangleAlert,
  X,
} from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../api/client";
import { useDocument, useReview, useUseCases } from "../api/hooks";
import type {
  DocumentDetail,
  DocumentStatus,
  Extraction,
  FieldSpec,
  Severity,
  UseCaseInfo,
} from "../api/types";
import { ConfidenceInfo } from "../components/ConfidenceInfo";
import { DemoDataBadge, FAKE_MODEL } from "../components/DemoDataBadge";
import { ErrorMessage } from "../components/ErrorMessage";
import { CARD_BUTTON_STYLE, ExportButton, isExportable } from "../components/ExportButton";
import { STATUS_TONES, StatusBadge } from "../components/StatusBadge";
import { Button, Card, Spinner } from "../components/ui";
import { formatDateTime, formatMs, formatPercent, formatUsd } from "../lib/format";
import {
  cellPath,
  changedFields,
  checkField,
  citedLines,
  editedFields,
  fieldIssues,
  parseFormValues,
  plainValues,
  pathField,
  rowPath,
  toFormValues,
  withoutEdited,
  worstSeverity,
  type FieldIssue,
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
  const { values, errors } = parseFormValues(useCase.fields, form);
  const changes = changedFields(extracted, values);
  const dirty = Object.keys(changes).length > 0;
  // Edited fields cover both unsaved edits and saved corrections, since the form
  // starts from the review's values. Checks ran on the extraction only, so their
  // messages no longer describe what an edited field holds.
  const edited = editedFields(extracted, values);
  const issues = withoutEdited(fieldIssues(extraction, useCase.fields), edited);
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
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="truncate text-[28px] leading-tight font-semibold tracking-tight">
                    {/* Same target as "View original": the name is where people click first. */}
                    <a
                      href={api.documentFileUrl(document.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open the original document in a new tab"
                      className="decoration-2 underline-offset-4 hover:text-accent-ink hover:underline"
                    >
                      {document.filename}
                    </a>
                  </h1>
                  <StatusBadge status={document.status} />
                  {extraction?.model === FAKE_MODEL && (
                    <DemoDataBadge>
                      No API key was set, so this document was read from a saved sample answer, not
                      by a live AI model.
                    </DemoDataBadge>
                  )}
                </div>
                {/* One line of facts, dot-separated, so the header reads as title + one sentence. */}
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                  <span>
                    Read as <span className="font-medium text-ink">{document.useCase}</span>
                  </span>
                  <span aria-hidden className="text-subtle">
                    ·
                  </span>
                  <span>Uploaded {formatDateTime(document.createdAt)}</span>
                  {review && (
                    <>
                      <span aria-hidden className="text-subtle">
                        ·
                      </span>
                      <span>
                        {review.action === "approve" ? "Approved" : "Rejected"}{" "}
                        {formatDateTime(review.createdAt)}
                      </span>
                    </>
                  )}
                </p>
                {extraction && <ExtractionDetails extraction={extraction} />}
              </div>
            </div>
          </div>
          <ConfidenceMeter
            confidence={document.confidence}
            threshold={useCase.autoApproveAbove}
            status={document.status}
          />
        </div>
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
        <DocumentLines documentId={document.id} lines={lines} highlighted={highlighted} />
        <Card
          title="Extracted fields"
          subtitle={extraction && <ChecksSummary extraction={extraction} />}
          actions={
            isExportable(document.status) && (
              <ExportButton useCase={document.useCase} ids={[document.id]}>
                Export CSV
              </ExportButton>
            )
          }
          className="self-start"
        >
          {extraction && (
            <ProblemBanners extraction={extraction} fields={useCase.fields} edited={edited} />
          )}
          <div className="space-y-4 p-4">
            <FieldsForm
              fields={useCase.fields}
              form={form}
              setForm={setForm}
              extraction={extraction}
              issues={issues}
              edited={edited}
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
/** Closed by default: these facts are for the curious, the fields are the point. */
function ExtractionDetails({ extraction }: { extraction: Extraction }) {
  return (
    <details className="group text-[13px] text-subtle">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded hover:text-muted focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" />
        Extraction details
      </summary>
      <dl className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 pl-[18px]">
        {extractionFacts(extraction).map(({ label, value }) => (
          <div key={label} className="flex items-baseline gap-1">
            <dt>{label}</dt>
            <dd className="text-muted tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

function extractionFacts(extraction: Extraction): { label: string; value: string }[] {
  const { model, promptVersion, usage, latencyMs, attempts } = extraction;
  return [
    { label: "AI model", value: model },
    { label: "Prompt version", value: promptVersion },
    { label: "Time taken", value: formatMs(latencyMs) },
    { label: "AI cost", value: formatUsd(usage.costUsd) },
    {
      label: "Tokens in / out",
      value: `${usage.inputTokens.toLocaleString()} / ${usage.outputTokens.toLocaleString()}`,
    },
    { label: "AI attempts", value: String(attempts) },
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

/**
 * One full-width strip per problem, at the top of the fields card: failed
 * checks, then values not found on the document line they came from. A problem
 * about a field the reviewer edited is struck through: it was about the old value.
 */
function ProblemBanners({
  extraction,
  fields,
  edited,
}: {
  extraction: Extraction;
  fields: FieldSpec[];
  edited: ReadonlySet<string>;
}) {
  const labels = new Map(fields.map((field) => [field.name, field.label]));
  const fieldNames = new Set(labels.keys());
  const problems: { key: string; severity: Severity; detail: string; path: FieldPath | null }[] = [
    ...extraction.checks
      .filter((check) => !check.pass)
      .map((check) => ({
        key: check.id,
        severity: check.severity,
        detail: check.detail,
        path: checkField(check.id, fieldNames),
      })),
    // An unverified value is a reason to look, not proof it's wrong: a warning.
    ...extraction.citationIssues.map((issue) => ({
      key: `citation:${issue.field}`,
      severity: "warning" as const,
      detail: issue.detail,
      path: issue.field,
    })),
  ];
  if (problems.length === 0) return null;
  return (
    <ul className="divide-y divide-white/60 border-b border-line text-sm">
      {problems.map(({ key, severity, detail, path }) => {
        const isError = severity === "error";
        const field = path === null ? null : pathField(path);
        const isEdited = field !== null && edited.has(field);
        const Icon = isEdited ? PencilLine : isError ? CircleX : TriangleAlert;
        return (
          <li
            key={key}
            className={`flex items-center gap-2.5 px-5 py-2.5 ${
              isEdited
                ? "bg-well text-muted"
                : isError
                  ? "bg-red-100 text-red-800"
                  : "bg-accent-soft text-accent-ink"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="font-semibold">
              {isEdited ? "Edited by you" : isError ? "Error" : "Warning"}
            </span>
            {/* As written: details often start with a field name ("poNumber is…"). */}
            {/* No rule id here: it's for developers; the Document types page lists them. */}
            <span className={`min-w-0 flex-1 ${isEdited ? "line-through" : ""}`}>{detail}</span>
            {path !== null && field !== null && (
              <button
                type="button"
                onClick={() => {
                  goToField(path);
                }}
                className="flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[13px] font-medium underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-current"
              >
                View {labels.get(field) ?? field}
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function fieldElementId(name: string): string {
  return `field-${name}`;
}

/**
 * Brings a field, or a single line-item cell, into view and puts the cursor in
 * it. Focusing also selects it, so its document lines light up on the left.
 */
function goToField(path: FieldPath) {
  const target = document.getElementById(fieldElementId(path));
  if (!target) return;
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  const input = target instanceof HTMLInputElement ? target : target.querySelector("input");
  // preventScroll: an instant focus scroll would cut the smooth one short.
  input?.focus({ preventScroll: true });
}

function DocumentLines({
  documentId,
  lines,
  highlighted,
}: {
  documentId: string;
  lines: string[];
  highlighted: number[];
}) {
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
        subtitle={<span className="text-[13px] text-muted">{lines.length} lines</span>}
        actions={
          <>
            {/* These lines are text pulled from the file and lose its layout; the
                original lets people check nothing was lost in reading it. */}
            <a
              href={api.documentFileUrl(documentId)}
              target="_blank"
              rel="noopener noreferrer"
              className={`${CARD_BUTTON_STYLE} hover:bg-well`}
            >
              <ExternalLink className="h-4 w-4" />
              View original
            </a>
          </>
        }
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
  issues: Map<FieldPath, FieldIssue[]>;
  edited: ReadonlySet<string>;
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
  edited,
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
  const severity = worstSeverity(messages);

  return (
    <div
      id={fieldElementId(field.name)}
      className={`rounded-lg border px-2.5 py-2 ${
        severity ? ISSUE_TONES[severity].box : "border-transparent"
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
      <IssueMessages issues={messages} className="ml-35" />
      {edited.has(field.name) && !error && <EditedNote className="ml-35" />}
    </div>
  );
}

/** Same colors as the check banners at the top of the card. */
const ISSUE_TONES: Record<Severity, { box: string; cell: string; text: string }> = {
  error: {
    box: "border-red-300 bg-red-100/50",
    cell: "border-red-300 bg-red-100/40",
    text: "text-red-800",
  },
  warning: {
    box: "border-accent bg-accent-soft/50",
    cell: "border-accent bg-accent-soft/40",
    text: "text-accent-ink",
  },
};

function IssueMessages({ issues, className = "" }: { issues: FieldIssue[]; className?: string }) {
  return issues.map((issue) => (
    <p
      key={issue.detail}
      className={`mt-1 text-xs ${ISSUE_TONES[issue.severity].text} ${className}`}
    >
      {issue.detail}
    </p>
  ));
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
  edited,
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
  const severity = worstSeverity(messages);

  return (
    <div
      id={fieldElementId(field.name)}
      className={`rounded-lg border px-2.5 py-2 ${
        severity ? ISSUE_TONES[severity].box : "border-transparent"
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
                  const cellSeverity = worstSeverity(cellMessages);
                  const error = errors.get(path);
                  return (
                    <input
                      key={item.name}
                      id={fieldElementId(path)}
                      aria-label={`${field.label} ${String(index + 1)} ${item.label}`}
                      type={item.kind === "date" ? "date" : "text"}
                      inputMode={item.kind === "number" ? "decimal" : undefined}
                      value={row[item.name] ?? ""}
                      disabled={disabled}
                      title={
                        [...cellMessages.map((issue) => issue.detail), error ?? ""]
                          .filter(Boolean)
                          .join("\n") || undefined
                      }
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
                          : cellSeverity
                            ? ISSUE_TONES[cellSeverity].cell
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
      <IssueMessages issues={messages} />
      {edited.has(field.name) && <EditedNote />}
    </div>
  );
}

/** Tells the reviewer this value is theirs, not the AI's. */
function EditedNote({ className = "" }: { className?: string }) {
  return (
    <p className={`mt-1 flex items-center gap-1 text-xs text-muted ${className}`}>
      <PencilLine className="h-3 w-3" />
      Edited by you
    </p>
  );
}
