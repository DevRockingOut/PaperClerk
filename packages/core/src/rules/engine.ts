export type Severity = "error" | "warning";

export interface CheckOutcome {
  pass: boolean;
  detail: string;
}

export interface Rule<T> {
  id: string;
  severity: Severity;
  check(data: T): CheckOutcome;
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
