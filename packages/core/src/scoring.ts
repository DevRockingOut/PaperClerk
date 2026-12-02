import type { CitationIssue } from "./citations";
import type { CheckResult } from "./rules/engine";

export type Route = "auto_approved" | "needs_review" | "failed";

// Starting values from PLAN.md; tune them with the eval's auto-approve precision.
// The web app's score tooltip (apps/web/src/components/ConfidenceInfo.tsx) repeats them.
export const PENALTY_WARNING = 0.1;
export const PENALTY_CITATION = 0.25;
export const PENALTY_RETRY = 0.1;

export interface ScoreInput {
  /** False when the output still didn't match the schema after the retry. */
  schemaValid: boolean;
  checks: readonly CheckResult[];
  citationIssues: readonly CitationIssue[];
  /** 1 for a first-try success, 2 when a retry was needed. */
  attempts: number;
  autoApproveAbove: number;
}

export interface Score {
  confidence: number;
  route: Route;
}

export function score(input: ScoreInput): Score {
  const failedWarnings = input.checks.filter((c) => c.severity === "warning" && !c.pass).length;
  const failedErrors = input.checks.filter((c) => c.severity === "error" && !c.pass).length;
  const retried = input.attempts > 1;

  const raw =
    1 -
    failedWarnings * PENALTY_WARNING -
    input.citationIssues.length * PENALTY_CITATION -
    (retried ? PENALTY_RETRY : 0);
  const confidence = Math.round(Math.min(1, Math.max(0, raw)) * 100) / 100;

  let route: Route;
  if (!input.schemaValid || failedErrors > 0) {
    route = "failed";
  } else if (confidence >= input.autoApproveAbove && input.citationIssues.length === 0) {
    route = "auto_approved";
  } else {
    route = "needs_review";
  }
  return { confidence, route };
}
