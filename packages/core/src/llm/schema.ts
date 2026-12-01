import { z } from "zod";
import { MAX_CITED_LINES } from "../citations";
import type { UseCase, ValueKind } from "../use-case";
import type { JsonSchema } from "./provider";

const lineNumbers = z.array(z.int().min(1)).max(MAX_CITED_LINES);

function valueSchema(kind: ValueKind) {
  switch (kind) {
    case "text":
      return z.string();
    case "number":
      return z.number();
    case "date":
      return z.iso.date();
  }
}

function cited(kind: ValueKind) {
  return z.object({ value: valueSchema(kind).nullable(), lines: lineNumbers });
}

/**
 * The shape the model must return: every field of the use case wrapped as
 * `{ value, lines }`. Line items cite each sub-field; the list itself cites nothing.
 * Parsing with it yields `ExtractedFields`.
 */
export function citedSchema(useCase: UseCase): z.ZodObject {
  const shape = Object.fromEntries(
    useCase.fields.map((field): [string, z.ZodType] => {
      if (field.kind !== "items") return [field.name, cited(field.kind)];
      const item = z.object(
        Object.fromEntries(field.itemFields.map((sub) => [sub.name, cited(sub.kind)] as const)),
      );
      return [field.name, z.object({ value: z.array(item), lines: z.array(z.int()).max(0) })];
    }),
  );
  return z.object(shape);
}

/** JSON Schema for the provider. Every property is required; absent values are `null`. */
export function toJsonSchema(schema: z.ZodType): JsonSchema {
  return z.toJSONSchema(schema, {
    target: "draft-2020-12",
    override: (ctx) => {
      // `format: "date"` says it all; Zod's long date regex would only cost tokens.
      if (ctx.jsonSchema.format === "date") delete ctx.jsonSchema.pattern;
    },
  });
}
