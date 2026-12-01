import { z } from "zod";
import type { FieldLabel, Rule, Severity } from "./rules/engine";
import { isMissing } from "./rules/helpers";

/** How a value is matched against its cited lines. */
export type ValueKind = "text" | "number" | "date";

export interface ScalarFieldSpec {
  name: string;
  /** From `.meta({ label })`, or the name in words ("invoiceNumber" → "Invoice number"). */
  label: string;
  kind: ValueKind;
  warnIfMissing: boolean;
}

export interface ItemsFieldSpec {
  name: string;
  label: string;
  kind: "items";
  warnIfMissing: boolean;
  itemFields: { name: string; label: string; kind: ValueKind }[];
}

export type FieldSpec = ScalarFieldSpec | ItemsFieldSpec;

export type UseCaseSchema = z.ZodObject;

export interface UseCaseConfig<S extends UseCaseSchema> {
  name: string;
  /**
   * Plain data shape. Supported fields: nullable `z.string()`,
   * `z.number()`, `z.iso.date()`, and `z.array(z.object(...))` of those.
   * Mark optional-but-usual fields with `.meta({ warnIfMissing: true })`.
   * Name a field for people with `.meta({ label: "PO number" })`.
   */
  schema: S;
  // NoInfer: S comes from `schema` alone, so the rules are typed by it.
  rules: NoInfer<Rule<z.infer<S>>>[];
  /** Minimum confidence to auto-approve. */
  autoApproveAbove?: number;
}

export interface UseCase<S extends UseCaseSchema = UseCaseSchema> {
  name: string;
  schema: S;
  /** The config's rules followed by one generated `warnIfMissing` rule per marked field. */
  rules: Rule<z.infer<S>>[];
  autoApproveAbove: number;
  fields: FieldSpec[];
}

export const DEFAULT_AUTO_APPROVE_ABOVE = 0.9;

const fieldMeta = z.object({ warnIfMissing: z.boolean(), label: z.string() }).partial();

interface Unwrapped {
  inner: z.ZodType;
  warnIfMissing: boolean;
  label: string | undefined;
}

/** Strips nullable/optional wrappers, collecting `.meta()` found on the way. */
function unwrap(schema: z.ZodType): Unwrapped {
  let inner = schema;
  let warnIfMissing = false;
  let label: string | undefined;
  for (;;) {
    const meta = fieldMeta.safeParse(inner.meta() ?? {});
    if (meta.success) {
      if (meta.data.warnIfMissing) warnIfMissing = true;
      label ??= meta.data.label;
    }
    if (inner instanceof z.ZodNullable || inner instanceof z.ZodOptional) {
      inner = inner.unwrap() as z.ZodType;
    } else {
      return { inner, warnIfMissing, label };
    }
  }
}

/** "invoiceNumber" → "Invoice number". Acronyms need a `.meta({ label })`. */
export function autoLabel(name: string): string {
  const words = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function valueKind(schema: z.ZodType, path: string): ValueKind {
  // ZodISODate must be tested first: it is a string format, not a ZodString.
  if (schema instanceof z.ZodISODate) return "date";
  if (schema instanceof z.ZodString) return "text";
  if (schema instanceof z.ZodNumber) return "number";
  throw new Error(
    `Unsupported schema type at "${path}": use z.string(), z.number() or z.iso.date()`,
  );
}

function describeFields(schema: UseCaseSchema): FieldSpec[] {
  return Object.entries(schema.shape).map(([name, fieldSchema]): FieldSpec => {
    const { inner, warnIfMissing, label: metaLabel } = unwrap(fieldSchema as z.ZodType);
    const label = metaLabel ?? autoLabel(name);
    if (inner instanceof z.ZodArray) {
      const element = unwrap(inner.element as z.ZodType).inner;
      if (!(element instanceof z.ZodObject)) {
        throw new Error(`Unsupported schema type at "${name}": arrays must contain z.object()`);
      }
      const itemFields = Object.entries(element.shape).map(([itemName, itemSchema]) => {
        const item = unwrap(itemSchema as z.ZodType);
        return {
          name: itemName,
          label: item.label ?? autoLabel(itemName),
          kind: valueKind(item.inner, `${name}[].${itemName}`),
        };
      });
      return { name, label, kind: "items", warnIfMissing, itemFields };
    }
    return { name, label, kind: valueKind(inner, name), warnIfMissing };
  });
}

function warnIfMissingRule<T>(field: string): Rule<T> {
  return {
    id: `warnIfMissing:${field}`,
    severity: "warning",
    describe: (label) => `${label(field)} is present (it usually is)`,
    check: (data) => {
      const value: unknown = (data as Record<string, unknown>)[field];
      return isMissing(value)
        ? { pass: false, detail: `${field} is usually present but is missing` }
        : { pass: true, detail: `${field} is present` };
    },
  };
}

export function defineUseCase<S extends UseCaseSchema>(config: UseCaseConfig<S>): UseCase<S> {
  const autoApproveAbove = config.autoApproveAbove ?? DEFAULT_AUTO_APPROVE_ABOVE;
  if (autoApproveAbove < 0 || autoApproveAbove > 1) {
    throw new Error(`autoApproveAbove must be between 0 and 1, got ${String(autoApproveAbove)}`);
  }
  const fields = describeFields(config.schema);
  const generated = fields
    .filter((field) => field.warnIfMissing)
    .map((field) => warnIfMissingRule<z.infer<S>>(field.name));
  return {
    name: config.name,
    schema: config.schema,
    rules: [...config.rules, ...generated],
    autoApproveAbove,
    fields,
  };
}

/** A rule as the Document types page shows it. */
export interface RuleInfo {
  id: string;
  severity: Severity;
  description: string;
}

export function describeRules(useCase: UseCase): RuleInfo[] {
  const labels = new Map(useCase.fields.map((field) => [field.name, field.label]));
  const label: FieldLabel = (field) => labels.get(field) ?? autoLabel(field);
  return useCase.rules.map((rule) => ({
    id: rule.id,
    severity: rule.severity,
    description: rule.describe(label),
  }));
}
