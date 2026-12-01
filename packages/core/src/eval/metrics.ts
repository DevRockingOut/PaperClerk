import type { DocumentResult, EvalSummary, Ratio } from "./schema";

/** Of the auto-approved documents, at least this share must be fully correct. */
export const AUTO_APPROVE_PRECISION_TARGET = 0.98;

export function ratio(count: number, total: number): Ratio {
  return { count, total, rate: total === 0 ? null : count / total };
}

/** Nearest-rank percentile: always one of the measured values. 0 for no values. */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1] ?? 0;
}

const allCorrect = (result: DocumentResult): boolean =>
  Object.values(result.fields).every((field) => field.correct);

/** The numbers an eval run reports. `fieldNames` sets the order of `fieldAccuracy`. */
export function summarize(
  fieldNames: readonly string[],
  results: readonly DocumentResult[],
): EvalSummary {
  const fieldAccuracy = Object.fromEntries(
    fieldNames.map((name) => [
      name,
      ratio(results.filter((r) => r.fields[name]?.correct === true).length, results.length),
    ]),
  );
  const correctFields = Object.values(fieldAccuracy).reduce((sum, r) => sum + r.count, 0);
  const withExpectedRoute = results.filter((r) => r.expectedRoute !== null);
  const autoApproved = results.filter((r) => r.route === "auto_approved");
  const totalCostUsd = results.reduce((sum, r) => sum + r.costUsd, 0);
  const latencies = results.map((r) => r.latencyMs);

  return {
    documents: results.length,
    fieldAccuracy,
    overallAccuracy: ratio(correctFields, fieldNames.length * results.length),
    allFieldsCorrect: ratio(results.filter(allCorrect).length, results.length),
    routeMatched: ratio(
      withExpectedRoute.filter((r) => r.route === r.expectedRoute).length,
      withExpectedRoute.length,
    ),
    autoApproved: ratio(autoApproved.length, results.length),
    autoApprovePrecision: ratio(autoApproved.filter(allCorrect).length, autoApproved.length),
    costPerDocumentUsd: results.length === 0 ? 0 : totalCostUsd / results.length,
    totalCostUsd,
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
  };
}
