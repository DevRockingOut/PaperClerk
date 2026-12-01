import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { useDocument, useReview, useUseCases } from "../api/hooks";
import type { DocumentDetail, Extraction, FieldSpec, UseCaseInfo } from "../api/types";
import { ErrorMessage } from "../components/ErrorMessage";
import { StatusBadge } from "../components/StatusBadge";
import { formatConfidence, formatDateTime, formatMs, formatUsd } from "../lib/format";
import {
  cellPath,
  changedFields,
  citedLines,
  fieldIssues,
  parseFormValues,
  plainValues,
  toFormValues,
  type FieldPath,
  type FormValues,
  type ItemRow,
} from "../lib/review-form";

const REVIEWABLE = new Set(["auto_approved", "needs_review", "failed"]);

export function ReviewPage() {
  const { id = "" } = useParams();
  const detail = useDocument(id);
  const useCases = useUseCases();

  const error = detail.error ?? useCases.error;
  if (error) return <ErrorMessage error={error} />;
  if (!detail.data || !useCases.data) return <p className="text-sm text-slate-500">Loading…</p>;

  const { document } = detail.data;
  const useCase = useCases.data.find((u) => u.name === document.useCase);
  if (!useCase) return <ErrorMessage error={`Unknown use case "${document.useCase}"`} />;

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
    <div className="space-y-4">
      <Link to="/" className="text-sm text-blue-700 hover:underline">
        ← Inbox
      </Link>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{document.filename}</h1>
        <StatusBadge status={document.status} />
        <span className="text-sm text-slate-600">
          {document.useCase} · confidence {formatConfidence(document.confidence)}
        </span>
      </header>
      {extraction && <ExtractionInfo extraction={extraction} />}
      {review && (
        <p className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm">
          {review.action === "approve" ? "Approved" : "Rejected"} on{" "}
          {formatDateTime(review.createdAt)}
        </p>
      )}
      {document.status === "processing" && (
        <p className="text-sm text-slate-500">Extracting… this page updates by itself.</p>
      )}
      {document.status === "failed" && !extraction && (
        <ErrorMessage error="Processing failed before any extraction. Fill the fields by hand, or reject." />
      )}
      {extraction && <ChecksList extraction={extraction} />}

      <div className="grid gap-4 lg:grid-cols-2">
        <DocumentLines lines={lines} highlighted={highlighted} />
        <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
          <FieldsForm
            fields={useCase.fields}
            form={form}
            setForm={setForm}
            extraction={extraction}
            issues={issues}
            errors={errors}
            selected={selected}
            onSelect={setSelected}
            disabled={!editable || reviewMutation.isPending}
          />
          {editable && (
            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                disabled={dirty || reviewMutation.isPending}
                title={dirty ? "You changed fields: use Fix and approve" : undefined}
                onClick={() => {
                  reviewMutation.mutate({ action: "approve" });
                }}
                className="rounded-md bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-40"
              >
                Approve
              </button>
              <button
                type="button"
                disabled={!dirty || errors.size > 0 || reviewMutation.isPending}
                onClick={() => {
                  reviewMutation.mutate({ action: "approve", fields: changes });
                }}
                className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40"
              >
                Fix and approve
              </button>
              <button
                type="button"
                disabled={reviewMutation.isPending}
                onClick={() => {
                  reviewMutation.mutate({ action: "reject" });
                }}
                className="ml-auto rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-40"
              >
                Reject
              </button>
            </div>
          )}
          {reviewMutation.error && <ErrorMessage error={reviewMutation.error} />}
        </section>
      </div>
    </div>
  );
}

function ExtractionInfo({ extraction }: { extraction: Extraction }) {
  const { model, promptVersion, usage, latencyMs, attempts } = extraction;
  return (
    <p className="text-xs text-slate-500">
      {model} · prompt {promptVersion} · {attempts} attempt{attempts === 1 ? "" : "s"} ·{" "}
      {formatMs(latencyMs)} · {formatUsd(usage.costUsd)} ({usage.inputTokens} in /{" "}
      {usage.outputTokens} out tokens)
    </p>
  );
}

function ChecksList({ extraction }: { extraction: Extraction }) {
  const failed = extraction.checks.filter((check) => !check.pass);
  const passed = extraction.checks.length - failed.length;
  const citationProblems = extraction.citationIssues.length;
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 text-sm">
      <p className="text-slate-600">
        {passed} of {extraction.checks.length} checks passed
        {citationProblems > 0 &&
          ` · ${String(citationProblems)} citation problem${citationProblems === 1 ? "" : "s"}`}
      </p>
      {failed.length > 0 && (
        <ul className="mt-2 space-y-1">
          {failed.map((check) => (
            <li key={check.id} className="flex gap-2">
              <span
                className={`h-fit rounded px-1.5 py-0.5 text-xs ${
                  check.severity === "error"
                    ? "bg-red-100 text-red-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {check.severity}
              </span>
              <span>
                <code>{check.id}</code>: {check.detail}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DocumentLines({ lines, highlighted }: { lines: string[]; highlighted: number[] }) {
  const first = highlighted[0];
  useEffect(() => {
    if (first === undefined) return;
    window.document
      .getElementById(`line-${String(first)}`)
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [first]);

  return (
    <section className="max-h-[75vh] overflow-auto rounded-lg border border-slate-200 bg-white py-2 font-mono text-xs">
      <ol>
        {lines.map((line, index) => {
          const number = index + 1;
          const isHighlighted = highlighted.includes(number);
          return (
            <li
              key={number}
              id={`line-${String(number)}`}
              className={`flex gap-3 px-3 py-0.5 ${isHighlighted ? "bg-blue-100" : ""}`}
            >
              <span className="w-8 shrink-0 text-right text-slate-400 select-none">{number}</span>
              <span className="whitespace-pre-wrap">{line}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

interface FieldsFormProps {
  fields: FieldSpec[];
  form: FormValues;
  setForm: (update: (form: FormValues) => FormValues) => void;
  extraction: Extraction | null;
  issues: Map<FieldPath, string[]>;
  errors: Map<FieldPath, string>;
  selected: FieldPath | null;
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
    <div className="space-y-3">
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
  selected,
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
      className={`rounded-md border p-2 ${
        flagged ? "border-amber-300 bg-amber-50" : "border-transparent"
      } ${selected === path ? "ring-2 ring-blue-300" : ""}`}
    >
      <label className="flex items-center gap-3 text-sm">
        <span className="w-32 shrink-0 font-medium text-slate-700">{field.name}</span>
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
          className={`min-w-0 flex-1 rounded border bg-white px-2 py-1 disabled:bg-slate-50 ${
            error ? "border-red-400" : "border-slate-300"
          }`}
        />
        <button
          type="button"
          onClick={() => {
            onSelect(path);
          }}
          className="w-20 shrink-0 text-right text-xs text-slate-500 hover:text-blue-700"
        >
          {lineLabel(lines)}
        </button>
      </label>
      {error && <p className="mt-1 ml-35 text-xs text-red-700">{error}</p>}
      {messages.map((message) => (
        <p key={message} className="mt-1 ml-35 text-xs text-amber-800">
          {message}
        </p>
      ))}
    </div>
  );
}

function ItemsField({
  field,
  rows,
  onChange,
  extraction,
  issues,
  errors,
  selected,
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
      className={`rounded-md border p-2 ${
        messages.length > 0 ? "border-amber-300 bg-amber-50" : "border-transparent"
      }`}
    >
      <div className="mb-1 text-sm font-medium text-slate-700">{field.name}</div>
      {rows.length === 0 ? (
        <p className="text-xs text-slate-500">No items extracted.</p>
      ) : (
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-500">
              {field.itemFields.map((item) => (
                <th
                  key={item.name}
                  // Descriptions need room; numbers and dates are short.
                  className={`px-1 font-normal ${item.kind === "text" ? "w-2/5" : ""}`}
                >
                  {item.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                {field.itemFields.map((item) => {
                  const path = cellPath(field.name, index, item.name);
                  const cellMessages = issues.get(path) ?? [];
                  const error = errors.get(path);
                  const lines = extraction ? citedLines(extraction.fields, path) : [];
                  return (
                    <td key={item.name} className="p-1 align-top">
                      <input
                        type={item.kind === "date" ? "date" : "text"}
                        inputMode={item.kind === "number" ? "decimal" : undefined}
                        value={row[item.name] ?? ""}
                        disabled={disabled}
                        title={[lineLabel(lines), ...cellMessages, error ?? ""]
                          .filter(Boolean)
                          .join("\n")}
                        onFocus={() => {
                          onSelect(path);
                        }}
                        onChange={(event) => {
                          onChange(field.name, index, item.name, event.target.value);
                        }}
                        className={`w-full rounded border px-1.5 py-1 disabled:bg-slate-50 ${
                          error
                            ? "border-red-400 bg-white"
                            : cellMessages.length > 0
                              ? "border-amber-400 bg-amber-50"
                              : "border-slate-300 bg-white"
                        } ${selected === path ? "ring-2 ring-blue-300" : ""}`}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {messages.map((message) => (
        <p key={message} className="mt-1 text-xs text-amber-800">
          {message}
        </p>
      ))}
    </div>
  );
}
