import { z } from "zod";
import { toPlainData } from "../citations";
import { extract } from "../extract";
import type { LlmProvider } from "../llm/provider";
import type { Pricing } from "../pricing";
import type { Route } from "../scoring";
import type { UseCase } from "../use-case";
import { compareFields } from "./compare";
import { expectedFileSchema, type DocumentResult } from "./schema";

export interface ExpectedAnswer {
  expectedRoute: Route | null;
  fields: Record<string, unknown>;
}

/** Validates an answer file: its fields must match the use case schema exactly. */
export function parseExpected(useCase: UseCase, raw: unknown): ExpectedAnswer {
  const file = expectedFileSchema.safeParse(raw);
  if (!file.success) throw new Error(`Invalid answer file:\n${z.prettifyError(file.error)}`);
  const fields = useCase.schema.safeParse(file.data.fields);
  if (!fields.success) {
    throw new Error(
      `Answer file doesn't match "${useCase.name}":\n${z.prettifyError(fields.error)}`,
    );
  }
  return { expectedRoute: file.data.expectedRoute ?? null, fields: fields.data };
}

export interface EvaluateInput {
  useCase: UseCase;
  /** Shown in reports, e.g. "invoice/003.pdf". */
  document: string;
  lines: readonly string[];
  expected: ExpectedAnswer;
  provider: LlmProvider;
  pricing: Pricing;
}

/** Runs the real extraction pipeline on one labelled document and grades it. */
export async function evaluateDocument(input: EvaluateInput): Promise<DocumentResult> {
  const { useCase, document, lines, expected, provider, pricing } = input;
  const extraction = await extract({ useCase, lines, provider, pricing });
  const actual = extraction.fields === null ? null : toPlainData(extraction.fields);
  return {
    document,
    fields: compareFields(useCase, expected.fields, actual),
    route: extraction.route,
    expectedRoute: expected.expectedRoute,
    confidence: extraction.confidence,
    costUsd: extraction.usage.costUsd,
    latencyMs: extraction.latencyMs,
    attempts: extraction.attempts,
  };
}
