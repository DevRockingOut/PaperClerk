// Response shapes of the PaperClerk API, as the browser receives them (dates
// are ISO strings). Shared shapes come from core as type-only imports, so no
// core code ends up in the bundle.
import type {
  CheckResult,
  CitationIssue,
  DocumentResult,
  EvalSummary,
  ExtractedFields,
  FieldSpec,
  Ratio,
  Route,
  RuleInfo,
  Severity,
} from "@paperclerk/core";

export type {
  CheckResult,
  CitationIssue,
  DocumentResult,
  EvalSummary,
  ExtractedFields,
  FieldSpec,
  Ratio,
  Route,
  RuleInfo,
  Severity,
};

export type DocumentStatus =
  "processing" | "auto_approved" | "needs_review" | "failed" | "approved" | "rejected";

export interface DocumentSummary {
  id: string;
  filename: string;
  mimeType: string;
  useCase: string;
  status: DocumentStatus;
  confidence: number | null;
  /** The model that read the document ("fake" for saved sample answers); null until it's read. */
  model: string | null;
  /** Why processing stopped before any extraction (provider down, no saved answer); null otherwise. */
  error: string | null;
  createdAt: string;
}

export interface Extraction {
  /** Empty when the output never matched the schema. */
  fields: ExtractedFields;
  checks: CheckResult[];
  citationIssues: CitationIssue[];
  confidence: number;
  route: Route;
  model: string;
  promptVersion: string;
  usage: { inputTokens: number; outputTokens: number; costUsd: number };
  latencyMs: number;
  attempts: number;
}

export interface Review {
  action: "approve" | "reject";
  /** Final plain values; null for a rejection. */
  fields: Record<string, unknown> | null;
  createdAt: string;
}

export interface DocumentDetail {
  document: DocumentSummary;
  lines: string[];
  extraction: Extraction | null;
  review: Review | null;
}

export interface ReviewRequest {
  action: "approve" | "reject";
  fields?: Record<string, unknown>;
}

export interface UseCaseInfo {
  name: string;
  autoApproveAbove: number;
  fields: FieldSpec[];
  rules: RuleInfo[];
}

export interface EvalRun {
  id: string;
  useCase: string;
  model: string;
  promptVersion: string;
  fieldResults: DocumentResult[];
  summary: EvalSummary;
  createdAt: string;
}
