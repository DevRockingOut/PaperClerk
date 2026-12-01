import { formatNumberedLines } from "../document/lines";
import type { FieldSpec, UseCase } from "../use-case";

/** Stored on every extraction and eval run. Bump it whenever the prompt text changes. */
export const PROMPT_VERSION = "2026-11-30.1";

function describeField(field: FieldSpec): string {
  if (field.kind !== "items") return `- ${field.name} (${field.kind})`;
  const subs = field.itemFields.map((sub) => `${sub.name} (${sub.kind})`).join(", ");
  return `- ${field.name}: a list, one entry per item, each with ${subs}`;
}

export function buildPrompt(
  useCase: UseCase,
  lines: readonly string[],
  previousError?: string,
): string {
  const parts = [
    `Extract the fields of this ${useCase.name} into JSON. The document may be in French or English.`,
    "",
    "Fields:",
    ...useCase.fields.map(describeField),
    "",
    "Rules:",
    "- Each field is { value, lines }. `lines` lists the numbers (1 to 3) of the document lines the value was read from.",
    "- In a list, each item's sub-fields cite their own lines; the list's own `lines` is [].",
    '- Return numbers as plain numbers (1250.5, not "1 250,50 $") and dates as YYYY-MM-DD.',
    "- Copy text values as written in the document.",
    "- If a field is not in the document, use { value: null, lines: [] }. Never guess.",
    "",
    "Document (each line starts with its number):",
    "<document>",
    formatNumberedLines(lines),
    "</document>",
  ];
  if (previousError !== undefined) {
    parts.push(
      "",
      "Your previous answer was rejected for this reason. Fix it and answer again:",
      previousError,
    );
  }
  return parts.join("\n");
}
