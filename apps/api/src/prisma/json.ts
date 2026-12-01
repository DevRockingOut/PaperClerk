import {
  documentResultSchema,
  z,
  type CheckResult,
  type CitationIssue,
  type ExtractedFields,
} from "@paperclerk/core";
import type { Prisma } from "../generated/prisma/client.ts";

// Prisma types JSON columns loosely, so every read goes through one of these.

const lineNumbers = z.array(z.number());
const cited = z.object({ value: z.union([z.string(), z.number(), z.null()]), lines: lineNumbers });
const citedItems = z.object({ value: z.array(z.record(z.string(), cited)), lines: lineNumbers });

export const extractedFieldsSchema: z.ZodType<ExtractedFields> = z.record(
  z.string(),
  z.union([cited, citedItems]),
);

export const checksSchema: z.ZodType<CheckResult[]> = z.array(
  z.object({
    id: z.string(),
    severity: z.enum(["error", "warning"]),
    pass: z.boolean(),
    detail: z.string(),
  }),
);

export const citationIssuesSchema: z.ZodType<CitationIssue[]> = z.array(
  z.object({
    field: z.string(),
    problem: z.enum(["missing", "invalid_line", "mismatch"]),
    detail: z.string(),
  }),
);

/** Plain values (no citations), as saved on a review. */
export const plainFieldsSchema = z.record(z.string(), z.unknown());

/** `eval_runs.fieldResults`: one graded document per entry, as written by `pnpm eval`. */
export const evalDocumentsSchema = z.array(documentResultSchema);

/**
 * Core's results are plain JSON data, but its interfaces have no index
 * signature, so Prisma's JSON input type rejects them. Widening to `object` first bridges that.
 */
export function toJson(value: object): Prisma.InputJsonValue {
  return value;
}
