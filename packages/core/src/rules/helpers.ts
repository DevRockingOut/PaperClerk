import { amountsEqual } from "../normalize/numbers";
import { inSentence, type CheckOutcome, type Rule } from "./engine";

type Amount = number | null | undefined;

/** Keys of T whose values are numbers (or null). */
type NumberKey<T> = {
  [K in keyof T]-?: T[K] extends Amount ? K : never;
}[keyof T] &
  string;

/** Keys of T whose values are strings (or null), e.g. ISO dates. */
type StringKey<T> = {
  [K in keyof T]-?: T[K] extends string | null | undefined ? K : never;
}[keyof T] &
  string;

export interface LineItemAmounts {
  quantity: Amount;
  unitPrice: Amount;
  amount: Amount;
}

const pass = (detail: string): CheckOutcome => ({ pass: true, detail });
const fail = (detail: string): CheckOutcome => ({ pass: false, detail });

// A rule whose inputs are missing passes: `required` and `warnIfMissing`
// already account for the gap, so it isn't penalised twice.
const skipped = (what: string): CheckOutcome => pass(`skipped: ${what} missing`);

const money = (n: number): string => n.toFixed(2);

export function isMissing(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/** Error when the field has no value. */
export function required<T>(field: NoInfer<keyof T & string>): Rule<T> {
  return {
    id: `required:${field}`,
    severity: "error",
    describe: (label) => `${label(field)} is present`,
    check: (data) =>
      isMissing(data[field]) ? fail(`${field} is missing`) : pass(`${field} is present`),
  };
}

/**
 * Error when `field` doesn't equal the sum of `terms` (±0.01).
 * Skipped when the total, or any term, is missing; callers write
 * `d.gst ?? 0` for terms that may legitimately be absent.
 * `termsLabel` names what is added up ("subtotal + GST + QST") so the
 * message tells a reviewer which numbers disagree.
 */
export function sumEquals<T>(
  field: NoInfer<NumberKey<T>>,
  terms: (data: NoInfer<T>) => Amount[],
  termsLabel: string,
): Rule<T> {
  return {
    id: `sumEquals:${field}`,
    severity: "error",
    describe: (label) => `${label(field)} equals the sum of ${termsLabel}`,
    check: (data) => {
      const total = data[field] as Amount;
      const values = terms(data);
      if (total == null) return skipped(field);
      if (values.length === 0) return skipped("terms");
      if (values.some((v) => v == null)) return skipped("a term");
      const sum = (values as number[]).reduce((a, b) => a + b, 0);
      return amountsEqual(sum, total)
        ? pass(`${field} ${money(total)} equals ${termsLabel}`)
        : fail(`${field} is ${money(total)}, but ${termsLabel} add up to ${money(sum)}`);
    },
  };
}

/** Error when `taxField` isn't `rate` × `baseField` (±0.01). */
export function taxRate<T>(
  taxField: NoInfer<NumberKey<T>>,
  baseField: NoInfer<NumberKey<T>>,
  rate: number,
): Rule<T> {
  const percent = `${String(Math.round(rate * 100_000) / 1000)}%`;
  return {
    id: `taxRate:${taxField}`,
    severity: "error",
    describe: (label) => `${label(taxField)} is ${percent} of the ${inSentence(label(baseField))}`,
    check: (data) => {
      const tax = data[taxField] as Amount;
      const base = data[baseField] as Amount;
      if (tax == null) return skipped(taxField);
      if (base == null) return skipped(baseField);
      const expected = base * rate;
      return amountsEqual(tax, expected)
        ? pass(`${taxField} ${money(tax)} is ${percent} of ${baseField}`)
        : fail(
            `${taxField} is ${money(tax)} but ${percent} of ${baseField} ${money(base)} is ${money(expected)}`,
          );
    },
  };
}

const MAX_AGE_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Today's date in the server's time zone, as an ISO string. */
function todayIso(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))
    .toISOString()
    .slice(0, 10);
}

/** Warning when the date is in the future or more than a year old. */
export function validDate<T>(field: NoInfer<StringKey<T>>): Rule<T> {
  return {
    id: `validDate:${field}`,
    severity: "warning",
    describe: (label) => `${label(field)} is not in the future or more than a year old`,
    check: (data) => {
      const value = data[field] as string | null | undefined;
      if (isMissing(value)) return skipped(field);
      const date = String(value);
      const today = todayIso();
      const oldest = new Date(Date.parse(today) - MAX_AGE_DAYS * DAY_MS).toISOString().slice(0, 10);
      // ISO dates compare correctly as strings.
      if (date > today) return fail(`${field} ${date} is in the future`);
      if (date < oldest) return fail(`${field} ${date} is more than a year old`);
      return pass(`${field} ${date} is plausible`);
    },
  };
}

/**
 * Warning when an item's quantity × unit price doesn't equal its amount
 * (±0.01). Only a warning: discount lines and rounded unit prices break
 * this legitimately. Items with a missing value are not checked.
 */
export function lineItemAmounts<T>(items: (data: NoInfer<T>) => LineItemAmounts[]): Rule<T> {
  return {
    id: "lineItemAmounts",
    severity: "warning",
    describe: () => "Each line item's quantity × unit price equals its amount",
    check: (data) => {
      const wrong = items(data).flatMap((item, index) => {
        const { quantity, unitPrice, amount } = item;
        if (quantity == null || unitPrice == null || amount == null) return [];
        const expected = quantity * unitPrice;
        return amountsEqual(expected, amount)
          ? []
          : [
              `item ${String(index + 1)}: ${String(quantity)} × ${money(unitPrice)} = ${money(expected)}, not ${money(amount)}`,
            ];
      });
      return wrong.length === 0
        ? pass("every line item's quantity × unit price equals its amount")
        : fail(wrong.join("; "));
    },
  };
}
