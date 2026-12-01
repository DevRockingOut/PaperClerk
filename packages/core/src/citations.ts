import { extractDates } from "./normalize/dates";
import { amountsEqual, extractNumbers } from "./normalize/numbers";
import { normalizeText } from "./normalize/text";
import type { UseCase, ValueKind } from "./use-case";

export type ScalarValue = string | number | null;

/** A value plus the document lines (numbered from 1) it was read from. */
export interface Cited<V = ScalarValue> {
  value: V;
  lines: number[];
}

/** Line items cite each of their sub-fields; the list itself cites nothing. */
export type CitedItems = Cited<Record<string, Cited>[]>;

/** Extracted fields as the model returns them. */
export type ExtractedFields = Record<string, Cited | CitedItems>;

export const MAX_CITED_LINES = 3;

export type CitationProblem = "missing" | "invalid_line" | "mismatch";

export interface CitationIssue {
  /** e.g. "total" or "lineItems[2].amount" */
  field: string;
  problem: CitationProblem;
  detail: string;
}

function valueOnLines(kind: ValueKind, value: string | number, cited: string[]): boolean {
  switch (kind) {
    case "text": {
      // Joined so a value wrapped over two lines (an address) still matches.
      return normalizeText(cited.join(" ")).includes(normalizeText(String(value)));
    }
    case "number": {
      if (typeof value !== "number") return false;
      return cited.some((line) => extractNumbers(line).some((n) => amountsEqual(n, value)));
    }
    case "date": {
      return cited.some((line) => extractDates(line).includes(String(value)));
    }
  }
}

/**
 * Checks one cited value against the document's numbered lines.
 * Returns null when the citation is fine. A null value needs no citation.
 */
export function checkCitation(
  field: string,
  kind: ValueKind,
  cited: Cited,
  lines: readonly string[],
): CitationIssue | null {
  if (cited.value === null) return null;
  if (cited.lines.length === 0) {
    return { field, problem: "missing", detail: `${field} has a value but cites no line` };
  }
  const badLine = cited.lines.find((n) => !Number.isInteger(n) || n < 1 || n > lines.length);
  if (cited.lines.length > MAX_CITED_LINES || badLine !== undefined) {
    return {
      field,
      problem: "invalid_line",
      detail: `${field} cites lines [${cited.lines.join(", ")}]; expected 1 to ${String(MAX_CITED_LINES)} lines between 1 and ${String(lines.length)}`,
    };
  }
  const citedText = cited.lines.map((n) => lines[n - 1] ?? "");
  if (!valueOnLines(kind, cited.value, citedText)) {
    return {
      field,
      problem: "mismatch",
      detail: `${field} "${String(cited.value)}" does not appear on line ${cited.lines.join(", ")}`,
    };
  }
  return null;
}

/** Every citation problem in an extraction. Fields absent from `fields` are skipped. */
export function checkCitations(
  useCase: UseCase,
  fields: ExtractedFields,
  lines: readonly string[],
): CitationIssue[] {
  return useCase.fields.flatMap((spec) => {
    const extracted = fields[spec.name];
    if (extracted === undefined) return [];
    if (spec.kind !== "items") {
      const issue = checkCitation(spec.name, spec.kind, extracted as Cited, lines);
      return issue ? [issue] : [];
    }
    const items = (extracted as CitedItems).value;
    return items.flatMap((item, index) =>
      spec.itemFields.flatMap((itemSpec) => {
        const cited = item[itemSpec.name];
        if (cited === undefined) return [];
        const issue = checkCitation(
          `${spec.name}[${String(index)}].${itemSpec.name}`,
          itemSpec.kind,
          cited,
          lines,
        );
        return issue ? [issue] : [];
      }),
    );
  });
}

function isCitedItems(field: Cited | CitedItems): field is CitedItems {
  return Array.isArray(field.value);
}

/** Drops the citations, leaving the plain data the rules check. */
export function toPlainData(fields: ExtractedFields): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fields).map(([name, field]) => [
      name,
      isCitedItems(field)
        ? field.value.map((item) =>
            Object.fromEntries(Object.entries(item).map(([key, cited]) => [key, cited.value])),
          )
        : field.value,
    ]),
  );
}
