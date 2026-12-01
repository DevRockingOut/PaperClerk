import { z } from "zod";

// Eval results are saved to a JSON file and to the `eval_runs` table, and read
// back by the API, so their shape is defined once, here, as Zod schemas.

export const routeSchema = z.enum(["auto_approved", "needs_review", "failed"]);

/** A labelled document's answer file (`001.expected.json`). */
export const expectedFileSchema = z.object({
  /** The route a correct extraction should take, e.g. "failed" for a wrong total. */
  expectedRoute: routeSchema.optional(),
  /** Plain values (no citations), checked against the use case schema separately. */
  fields: z.record(z.string(), z.unknown()),
});

export const fieldResultSchema = z.object({
  correct: z.boolean(),
  expected: z.unknown(),
  /** Null when the extraction never matched the schema. */
  actual: z.unknown(),
});

export const documentResultSchema = z.object({
  document: z.string(),
  fields: z.record(z.string(), fieldResultSchema),
  route: routeSchema,
  expectedRoute: routeSchema.nullable(),
  confidence: z.number(),
  costUsd: z.number(),
  latencyMs: z.number(),
  attempts: z.number(),
});

/** `count` out of `total`; `rate` is null when `total` is 0. */
export const ratioSchema = z.object({
  count: z.number(),
  total: z.number(),
  rate: z.number().nullable(),
});

export const evalSummarySchema = z.object({
  documents: z.number(),
  /** Per field, in the use case's field order. */
  fieldAccuracy: z.record(z.string(), ratioSchema),
  overallAccuracy: ratioSchema,
  allFieldsCorrect: ratioSchema,
  /** Over the documents whose answer file sets `expectedRoute`. */
  routeMatched: ratioSchema,
  autoApproved: ratioSchema,
  /** Of the auto-approved documents, the share where every field is correct. */
  autoApprovePrecision: ratioSchema,
  costPerDocumentUsd: z.number(),
  totalCostUsd: z.number(),
  p50Ms: z.number(),
  p95Ms: z.number(),
});

/** One saved run: the JSON file in `evals/results/`, and an `eval_runs` row. */
export const evalRunSchema = z.object({
  useCase: z.string(),
  model: z.string(),
  promptVersion: z.string(),
  createdAt: z.iso.datetime(),
  documents: z.array(documentResultSchema),
  summary: evalSummarySchema,
});

export type ExpectedFile = z.infer<typeof expectedFileSchema>;
export type FieldResult = z.infer<typeof fieldResultSchema>;
export type DocumentResult = z.infer<typeof documentResultSchema>;
export type Ratio = z.infer<typeof ratioSchema>;
export type EvalSummary = z.infer<typeof evalSummarySchema>;
export type EvalRun = z.infer<typeof evalRunSchema>;
