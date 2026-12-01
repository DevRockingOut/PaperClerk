import { z } from "zod";
import { checkCitations, toPlainData, type CitationIssue, type ExtractedFields } from "./citations";
import { buildPrompt, PROMPT_VERSION } from "./llm/prompt";
import { LlmOutputError, type LlmProvider, type TokenUsage } from "./llm/provider";
import { citedSchema, toJsonSchema } from "./llm/schema";
import { costUsd, type Pricing } from "./pricing";
import { runRules, type CheckResult } from "./rules/engine";
import { score, type Route } from "./scoring";
import type { UseCase } from "./use-case";

/** One try plus one retry. */
export const MAX_ATTEMPTS = 2;

export interface ExtractInput {
  useCase: UseCase;
  lines: readonly string[];
  provider: LlmProvider;
  pricing: Pricing;
}

export interface Extraction {
  /** Null when the output never matched the schema. */
  fields: ExtractedFields | null;
  checks: CheckResult[];
  citationIssues: CitationIssue[];
  confidence: number;
  route: Route;
  model: string;
  promptVersion: string;
  usage: TokenUsage & { costUsd: number };
  /** Wall time of all model calls, retries included. */
  latencyMs: number;
  attempts: number;
  /** Why the last attempt was rejected, when the output never matched the schema. */
  error: string | null;
}

type Attempt =
  | { ok: true; fields: ExtractedFields; data: Record<string, unknown> }
  | { ok: false; error: string };

/** Validates the model's JSON: first the cited shape, then the plain data against the use case. */
function validate(useCase: UseCase, raw: unknown): Attempt {
  const cited = citedSchema(useCase).safeParse(raw);
  if (!cited.success) return { ok: false, error: z.prettifyError(cited.error) };
  const fields = cited.data as ExtractedFields;
  const plain = useCase.schema.safeParse(toPlainData(fields));
  if (!plain.success) return { ok: false, error: z.prettifyError(plain.error) };
  return { ok: true, fields, data: plain.data };
}

/** extract → validate → retry once → verify → score. */
export async function extract(input: ExtractInput): Promise<Extraction> {
  const { useCase, lines, provider, pricing } = input;
  const jsonSchema = toJsonSchema(citedSchema(useCase));
  const usage = { inputTokens: 0, outputTokens: 0, costUsd: 0 };
  let model = "unknown";
  let attempts = 0;
  let result: Attempt = { ok: false, error: "no attempt made" };

  const started = performance.now();
  while (attempts < MAX_ATTEMPTS && !result.ok) {
    attempts += 1;
    const prompt = buildPrompt(useCase, lines, attempts > 1 ? result.error : undefined);
    try {
      const response = await provider.extract(prompt, jsonSchema);
      model = response.model;
      addUsage(usage, response.usage, response.model, pricing);
      result = validate(useCase, response.data);
    } catch (error) {
      if (!(error instanceof LlmOutputError)) throw error;
      model = error.model;
      addUsage(usage, error.usage, error.model, pricing);
      result = { ok: false, error: error.message };
    }
  }
  const latencyMs = Math.round(performance.now() - started);

  const checks = result.ok ? runRules(useCase.rules, result.data) : [];
  const citationIssues = result.ok ? checkCitations(useCase, result.fields, lines) : [];
  const { confidence, route } = score({
    schemaValid: result.ok,
    checks,
    citationIssues,
    attempts,
    autoApproveAbove: useCase.autoApproveAbove,
  });

  return {
    fields: result.ok ? result.fields : null,
    checks,
    citationIssues,
    confidence,
    route,
    model,
    promptVersion: PROMPT_VERSION,
    usage,
    latencyMs,
    attempts,
    error: result.ok ? null : result.error,
  };
}

function addUsage(
  total: TokenUsage & { costUsd: number },
  usage: TokenUsage,
  model: string,
  pricing: Pricing,
): void {
  total.inputTokens += usage.inputTokens;
  total.outputTokens += usage.outputTokens;
  total.costUsd += costUsd(usage, model, pricing);
}
