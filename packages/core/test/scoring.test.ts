import { describe, expect, it } from "vitest";
import type { CitationIssue } from "../src/citations";
import type { CheckResult } from "../src/rules/engine";
import { score, type ScoreInput } from "../src/scoring";

const ok: CheckResult = { id: "ok", severity: "error", pass: true, detail: "" };
const warning: CheckResult = { id: "w", severity: "warning", pass: false, detail: "" };
const error: CheckResult = { id: "e", severity: "error", pass: false, detail: "" };
const citation: CitationIssue = { field: "total", problem: "mismatch", detail: "" };

const input = (overrides: Partial<ScoreInput> = {}): ScoreInput => ({
  schemaValid: true,
  checks: [ok],
  citationIssues: [],
  attempts: 1,
  autoApproveAbove: 0.9,
  ...overrides,
});

describe("score", () => {
  it("auto-approves a clean extraction with confidence 1", () => {
    expect(score(input())).toEqual({ confidence: 1, route: "auto_approved" });
  });

  it("subtracts 0.10 per failed warning", () => {
    expect(score(input({ checks: [warning] }))).toEqual({
      confidence: 0.9,
      route: "auto_approved",
    });
    expect(score(input({ checks: [warning, warning, warning] }))).toEqual({
      confidence: 0.7,
      route: "needs_review",
    });
  });

  it("subtracts 0.10 for a retry", () => {
    expect(score(input({ attempts: 2, checks: [warning] })).confidence).toBe(0.8);
  });

  it("never auto-approves with a citation problem, even above the threshold", () => {
    expect(score(input({ citationIssues: [citation], autoApproveAbove: 0.5 }))).toEqual({
      confidence: 0.75,
      route: "needs_review",
    });
  });

  it("fails on any error-level rule, whatever the score", () => {
    expect(score(input({ checks: [error] }))).toEqual({ confidence: 1, route: "failed" });
  });

  it("fails when the output never matched the schema", () => {
    expect(score(input({ schemaValid: false, attempts: 2, checks: [] })).route).toBe("failed");
  });

  it("keeps the confidence between 0 and 1", () => {
    const issues = [citation, citation, citation, citation, citation];
    expect(score(input({ citationIssues: issues })).confidence).toBe(0);
  });

  it("treats the threshold as inclusive", () => {
    expect(score(input({ checks: [warning], autoApproveAbove: 0.9 })).route).toBe("auto_approved");
    expect(score(input({ checks: [warning], autoApproveAbove: 0.91 })).route).toBe("needs_review");
  });
});
