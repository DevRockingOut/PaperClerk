export type Severity = "error" | "warning";

export interface CheckOutcome {
  pass: boolean;
  detail: string;
}

/** A field's display label, e.g. "invoiceNumber" → "Invoice number". */
export type FieldLabel = (field: string) => string;

export interface Rule<T> {
  id: string;
  severity: Severity;
  /**
   * What the rule checks, in one plain sentence for the Document types page.
   * Takes the use case's field labels because rules only know field keys.
   */
  describe(label: FieldLabel): string;
  check(data: T): CheckOutcome;
}

/** Lowercases a label for mid-sentence use, but keeps acronyms ("GST", "PO number"). */
export function inSentence(label: string): string {
  return /^[A-Z]{2}/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1);
}

/** One rule's result, in the shape the API returns under `checks`. */
export interface CheckResult extends CheckOutcome {
  id: string;
  severity: Severity;
}

export function runRules<T>(rules: readonly Rule<T>[], data: T): CheckResult[] {
  return rules.map((rule) => ({
    id: rule.id,
    severity: rule.severity,
    ...rule.check(data),
  }));
}
