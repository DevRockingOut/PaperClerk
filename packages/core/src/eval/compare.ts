import { amountsEqual } from "../normalize/numbers";
import { normalizeText } from "../normalize/text";
import type { UseCase, ValueKind } from "../use-case";
import type { FieldResult } from "./schema";

/**
 * Same normalization as citations: text ignores case, accents and extra
 * spaces, numbers match within ±0.01, dates must be the same calendar date.
 * Null only matches null.
 */
export function valuesMatch(kind: ValueKind, expected: unknown, actual: unknown): boolean {
  if (expected === null || actual === null) return expected === actual;
  switch (kind) {
    case "text":
      return (
        typeof expected === "string" &&
        typeof actual === "string" &&
        normalizeText(expected) === normalizeText(actual)
      );
    case "number":
      return (
        typeof expected === "number" && typeof actual === "number" && amountsEqual(expected, actual)
      );
    case "date":
      // Both sides passed the use case schema, so they are ISO dates.
      return typeof expected === "string" && expected === actual;
  }
}

function itemsMatch(
  itemFields: readonly { name: string; kind: ValueKind }[],
  expected: unknown,
  actual: unknown,
): boolean {
  if (!Array.isArray(expected) || !Array.isArray(actual)) return false;
  if (expected.length !== actual.length) return false;
  return expected.every((expectedItem: Record<string, unknown>, index) => {
    const actualItem = actual[index] as Record<string, unknown>;
    return itemFields.every(({ name, kind }) =>
      valuesMatch(kind, expectedItem[name] ?? null, actualItem[name] ?? null),
    );
  });
}

/**
 * Compares every field of the use case. `actual` is null when the extraction
 * never matched the schema: then every field counts as wrong.
 */
export function compareFields(
  useCase: UseCase,
  expected: Record<string, unknown>,
  actual: Record<string, unknown> | null,
): Record<string, FieldResult> {
  return Object.fromEntries(
    useCase.fields.map((spec) => {
      const want = expected[spec.name] ?? null;
      if (actual === null) return [spec.name, { correct: false, expected: want, actual: null }];
      const got = actual[spec.name] ?? null;
      const correct =
        spec.kind === "items"
          ? itemsMatch(spec.itemFields, want, got)
          : valuesMatch(spec.kind, want, got);
      return [spec.name, { correct, expected: want, actual: got }];
    }),
  );
}
