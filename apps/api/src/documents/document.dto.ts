import type { CheckResult, CitationIssue, ExtractedFields, Route } from "@paperclerk/core";
import type {
  Document,
  DocumentStatus,
  Extraction,
  Review,
  ReviewAction,
} from "../generated/prisma/client.ts";
import {
  checksSchema,
  citationIssuesSchema,
  extractedFieldsSchema,
  plainFieldsSchema,
} from "../prisma/json";

export interface DocumentDto {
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
  createdAt: Date;
}

export interface ExtractionDto {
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

export interface ReviewDto {
  action: ReviewAction;
  fields: Record<string, unknown> | null;
  createdAt: Date;
}

export interface DocumentDetailDto {
  document: DocumentDto;
  lines: string[];
  extraction: ExtractionDto | null;
  review: ReviewDto | null;
}

export function toDocumentDto(
  document: Document & { extraction?: { model: string } | null },
): DocumentDto {
  const { id, filename, mimeType, useCase, status, confidence, error, createdAt } = document;
  const model = document.extraction?.model ?? null;
  return { id, filename, mimeType, useCase, status, confidence, model, error, createdAt };
}

export function toExtractionDto(extraction: Extraction): ExtractionDto {
  return {
    fields: extraction.fields === null ? {} : extractedFieldsSchema.parse(extraction.fields),
    checks: checksSchema.parse(extraction.checks),
    citationIssues: citationIssuesSchema.parse(extraction.citationIssues),
    confidence: extraction.confidence,
    route: extraction.route,
    model: extraction.model,
    promptVersion: extraction.promptVersion,
    usage: {
      inputTokens: extraction.inputTokens,
      outputTokens: extraction.outputTokens,
      costUsd: extraction.costUsd,
    },
    latencyMs: extraction.latencyMs,
    attempts: extraction.attempts,
  };
}

export function toDetailDto(
  document: Document & { extraction: Extraction | null; review: Review | null },
): DocumentDetailDto {
  const { review } = document;
  return {
    document: toDocumentDto(document),
    lines: document.lines,
    extraction: document.extraction ? toExtractionDto(document.extraction) : null,
    review: review
      ? {
          action: review.action,
          fields: review.fields === null ? null : plainFieldsSchema.parse(review.fields),
          createdAt: review.createdAt,
        }
      : null,
  };
}
