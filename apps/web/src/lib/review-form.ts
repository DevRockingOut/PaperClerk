// Pure helpers behind the Review page: which fields are flagged, which lines a
// field cites, and turning form inputs back into API values. They only reshape
// what the API returns; every real check runs again on the server.
import type { Extraction, ExtractedFields, FieldSpec, Severity } from "../api/types";

/**
 * A scalar field ("total"), a line-item cell ("lineItems[2].amount"), as
 * citation issues name them, or a whole line item ("lineItems[2]").
 */
export type FieldPath = string;

export function cellPath(field: string, index: number, itemField: string): FieldPath {
  return `${field}[${String(index)}].${itemField}`;
}

/**
 * The field a check is about, read from the rule id convention `<rule>:<field>`
 * (`sumEquals:total`, `warnIfMissing:poNumber`). `lineItemAmounts` checks the
 * line items. Checks spanning several fields (a custom rule like
 * `dueDateNotBeforeInvoiceDate`) return null and are only listed.
 */
export function checkField(checkId: string, fieldNames: ReadonlySet<string>): string | null {
  const name = checkId === "lineItemAmounts" ? "lineItems" : checkId.split(":")[1];
  return name !== undefined && fieldNames.has(name) ? name : null;
}

/** A problem shown on a field, colored like the check banner of the same severity. */
export interface FieldIssue {
  detail: string;
  severity: Severity;
}

/** Problems per field path: citation issues and failed checks. A path with problems is flagged. */
export function fieldIssues(
  extraction: Extraction | null,
  fields: readonly FieldSpec[],
): Map<FieldPath, FieldIssue[]> {
  const issues = new Map<FieldPath, FieldIssue[]>();
  if (!extraction) return issues;
  const add = (path: FieldPath, detail: string, severity: Severity) => {
    issues.set(path, [...(issues.get(path) ?? []), { detail, severity }]);
  };
  // An unverified value is a reason to look, not proof it's wrong: a warning.
  for (const issue of extraction.citationIssues) add(issue.field, issue.detail, "warning");
  const fieldNames = new Set(fields.map((field) => field.name));
  for (const check of extraction.checks) {
    if (check.pass) continue;
    const field = checkField(check.id, fieldNames);
    // The detail alone: rule ids are for developers, not reviewers.
    if (field !== null) add(field, check.detail, check.severity);
  }
  return issues;
}

/** The severity a field is highlighted with: error wins over warning; null when it has no issues. */
export function worstSeverity(issues: readonly FieldIssue[]): Severity | null {
  if (issues.length === 0) return null;
  return issues.some((issue) => issue.severity === "error") ? "error" : "warning";
}

/** The top-level field a path belongs to: "lineItems[2].amount" → "lineItems". */
export function pathField(path: FieldPath): string {
  return path.split(/[[.]/)[0] ?? path;
}

/**
 * Drops the problems of fields the reviewer edited: they describe the
 * extracted value, not the one now in the form, so showing them next to the
 * new value reads as if the new value were wrong.
 */
export function withoutEdited(
  issues: ReadonlyMap<FieldPath, FieldIssue[]>,
  edited: ReadonlySet<string>,
): Map<FieldPath, FieldIssue[]> {
  return new Map([...issues].filter(([path]) => !edited.has(pathField(path))));
}

/** The lines a field or cell cites; [] when nothing was extracted for it. */
export function citedLines(fields: ExtractedFields, path: FieldPath): number[] {
  const match = /^(\w+)\[(\d+)\](?:\.(\w+))?$/.exec(path);
  if (!match) {
    const field = fields[path];
    return field && !Array.isArray(field.value) ? field.lines : [];
  }
  const [, name = "", index = "", itemField] = match;
  const field = fields[name];
  if (!field || !Array.isArray(field.value)) return [];
  const item = field.value[Number(index)];
  if (!item) return [];
  if (itemField !== undefined) return item[itemField]?.lines ?? [];
  // A whole line item ("lineItems[2]"): every line its cells cite.
  const lines = new Set(Object.values(item).flatMap((cell) => cell.lines));
  return [...lines].sort((a, b) => a - b);
}

export function rowPath(field: string, index: number): FieldPath {
  return `${field}[${String(index)}]`;
}

/** Extracted values without their citations. */
export function plainValues(fields: ExtractedFields): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fields).map(([name, field]) => [
      name,
      Array.isArray(field.value)
        ? field.value.map((item) =>
            Object.fromEntries(Object.entries(item).map(([key, cell]) => [key, cell.value])),
          )
        : field.value,
    ]),
  );
}

export type ItemRow = Record<string, string>;
/** Input strings: one per scalar field, one row of cells per line item. */
export type FormValues = Record<string, string | ItemRow[]>;

function toInput(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function toFormValues(
  fields: readonly FieldSpec[],
  values: Record<string, unknown>,
): FormValues {
  return Object.fromEntries(
    fields.map((field): [string, string | ItemRow[]] => {
      const value = values[field.name];
      if (field.kind !== "items") return [field.name, toInput(value)];
      const items = Array.isArray(value) ? value.filter(isRecord) : [];
      return [
        field.name,
        items.map((item) =>
          Object.fromEntries(field.itemFields.map(({ name }) => [name, toInput(item[name])])),
        ),
      ];
    }),
  );
}

function parseInput(
  kind: "text" | "number" | "date",
  input: string,
): { value: string | number | null } | { error: string } {
  const text = input.trim();
  if (text === "") return { value: null };
  if (kind !== "number") return { value: text };
  // Accept a decimal comma, as French documents write it.
  const number = Number(text.replace(",", "."));
  return Number.isFinite(number) ? { value: number } : { error: "Not a number" };
}

/** Form inputs back to plain values; `errors` is keyed by field path. */
export function parseFormValues(
  fields: readonly FieldSpec[],
  form: FormValues,
): { values: Record<string, unknown>; errors: Map<FieldPath, string> } {
  const values: Record<string, unknown> = {};
  const errors = new Map<FieldPath, string>();
  for (const field of fields) {
    const input = form[field.name];
    if (field.kind !== "items") {
      const parsed = parseInput(field.kind, typeof input === "string" ? input : "");
      if ("error" in parsed) errors.set(field.name, parsed.error);
      else values[field.name] = parsed.value;
      continue;
    }
    const rows = Array.isArray(input) ? input : [];
    values[field.name] = rows.map((row, index) =>
      Object.fromEntries(
        field.itemFields.map(({ name, kind }) => {
          const parsed = parseInput(kind, row[name] ?? "");
          if ("error" in parsed) {
            errors.set(cellPath(field.name, index, name), parsed.error);
            return [name, null];
          }
          return [name, parsed.value];
        }),
      ),
    );
  }
  return { values, errors };
}

/** Compared by content: Postgres jsonb doesn't keep object key order. */
function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => sameValue(item, b[i]));
  }
  if (isRecord(a) && isRecord(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every((key) => sameValue(a[key] ?? null, b[key] ?? null));
  }
  return a === b;
}

/**
 * Fields whose form value differs from the extracted one. Unlike
 * `changedFields`, a field the extraction lacks counts as edited only once it
 * holds a value, so an untouched blank field isn't marked as edited.
 */
export function editedFields(
  extracted: Record<string, unknown>,
  values: Record<string, unknown>,
): Set<string> {
  return new Set(
    Object.keys(values).filter(
      (name) => !sameValue(blankAsNull(extracted[name]), blankAsNull(values[name])),
    ),
  );
}

/** A missing value, null and no line items all mean "nothing there". */
function blankAsNull(value: unknown): unknown {
  return value === undefined || (Array.isArray(value) && value.length === 0) ? null : value;
}

/**
 * The `fields` to send with "Fix and approve": every value that differs from
 * the extraction, plus any field the extraction lacks (a failed extraction
 * has none), since the server checks the merged result against the schema.
 */
export function changedFields(
  extracted: Record<string, unknown>,
  values: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(values).filter(
      ([name, value]) => !(name in extracted) || !sameValue(extracted[name], value),
    ),
  );
}
