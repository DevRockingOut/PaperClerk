import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inSentence, runRules, type FieldLabel, type Rule } from "../src/rules/engine";
import { lineItemAmounts, required, sumEquals, taxRate, validDate } from "../src/rules/helpers";

interface Doc {
  name: string | null;
  date: string | null;
  subtotal: number | null;
  gst: number | null;
  total: number | null;
  items: { quantity: number | null; unitPrice: number | null; amount: number | null }[];
}

const doc = (overrides: Partial<Doc> = {}): Doc => ({
  name: "Acme",
  date: "2026-11-12",
  subtotal: 100,
  gst: 5,
  total: 105,
  items: [
    { quantity: 2, unitPrice: 30, amount: 60 },
    { quantity: 1, unitPrice: 40, amount: 40 },
  ],
  ...overrides,
});

describe("runRules", () => {
  it("returns one result per rule with its id and severity", () => {
    const rules: Rule<Doc>[] = [required("name"), validDate("date")];
    expect(runRules(rules, doc({ name: null }))).toEqual([
      { id: "required:name", severity: "error", pass: false, detail: "name is missing" },
      expect.objectContaining({ id: "validDate:date", severity: "warning" }),
    ]);
  });
});

describe("required", () => {
  it("fails on null and blank strings", () => {
    expect(required<Doc>("name").check(doc({ name: null })).pass).toBe(false);
    expect(required<Doc>("name").check(doc({ name: "   " })).pass).toBe(false);
  });

  it("passes on a value, including zero", () => {
    expect(required<Doc>("name").check(doc()).pass).toBe(true);
    expect(required<Doc>("gst").check(doc({ gst: 0 })).pass).toBe(true);
  });
});

describe("sumEquals", () => {
  const totalRule = sumEquals<Doc>("total", (d) => [d.subtotal, d.gst ?? 0], "subtotal + GST");
  const subtotalRule = sumEquals<Doc>(
    "subtotal",
    (d) => d.items.map((i) => i.amount),
    "the item amounts",
  );

  it("passes when the totals add up", () => {
    expect(totalRule.check(doc()).pass).toBe(true);
    expect(subtotalRule.check(doc()).pass).toBe(true);
  });

  it("tolerates one cent of rounding", () => {
    expect(totalRule.check(doc({ total: 105.01 })).pass).toBe(true);
  });

  it("fails when the total doesn't add up, and names the parts", () => {
    const outcome = totalRule.check(doc({ total: 150 }));
    expect(outcome).toEqual({
      pass: false,
      detail: "total is 150.00, but subtotal + GST add up to 105.00",
    });
  });

  it("fails when the line items don't add up to the subtotal", () => {
    expect(subtotalRule.check(doc({ subtotal: 90, total: 94.5, gst: 4.5 })).pass).toBe(false);
  });

  it("is skipped when the total or a term is missing", () => {
    expect(totalRule.check(doc({ total: null }))).toEqual({
      pass: true,
      detail: "skipped: total missing",
    });
    expect(totalRule.check(doc({ subtotal: null })).pass).toBe(true);
    expect(subtotalRule.check(doc({ items: [] })).pass).toBe(true);
  });
});

describe("taxRate", () => {
  const gst = taxRate<Doc>("gst", "subtotal", 0.05);
  const qst = taxRate<Doc>("gst", "subtotal", 0.09975);

  it("passes when the tax matches the rate", () => {
    expect(gst.check(doc()).pass).toBe(true);
  });

  it("accepts a tax rounded to the cent", () => {
    // 1234.56 × 9.975% = 123.1474 → 123.15 on the invoice
    expect(qst.check(doc({ subtotal: 1234.56, gst: 123.15 })).pass).toBe(true);
  });

  it("fails on a wrong rate", () => {
    const outcome = gst.check(doc({ gst: 7 }));
    expect(outcome.pass).toBe(false);
    expect(outcome.detail).toBe("gst is 7.00 but 5% of subtotal 100.00 is 5.00");
  });

  it("is skipped when no tax is charged", () => {
    expect(gst.check(doc({ gst: null })).pass).toBe(true);
  });
});

describe("validDate", () => {
  const rule = validDate<Doc>("date");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 30, 12));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is a warning", () => {
    expect(rule.severity).toBe("warning");
  });

  it("passes for today and recent dates", () => {
    expect(rule.check(doc({ date: "2026-11-30" })).pass).toBe(true);
    expect(rule.check(doc({ date: "2025-11-30" })).pass).toBe(true);
  });

  it("fails for a future date", () => {
    expect(rule.check(doc({ date: "2026-12-01" }))).toEqual({
      pass: false,
      detail: "date 2026-12-01 is in the future",
    });
  });

  it("fails for a date more than a year old", () => {
    expect(rule.check(doc({ date: "2025-11-29" })).pass).toBe(false);
  });

  it("is skipped when the date is missing", () => {
    expect(rule.check(doc({ date: null })).pass).toBe(true);
  });
});

describe("lineItemAmounts", () => {
  const rule = lineItemAmounts<Doc>((d) => d.items);

  it("is a warning", () => {
    expect(rule.severity).toBe("warning");
  });

  it("passes when quantity × unit price equals the amount", () => {
    expect(rule.check(doc()).pass).toBe(true);
  });

  it("names the items that don't match", () => {
    const items = [
      { quantity: 2, unitPrice: 30, amount: 60 },
      { quantity: 3, unitPrice: 10, amount: 25 },
    ];
    expect(rule.check(doc({ items }))).toEqual({
      pass: false,
      detail: "item 2: 3 × 10.00 = 30.00, not 25.00",
    });
  });

  it("skips items with a missing value", () => {
    const items = [{ quantity: null, unitPrice: 30, amount: 99 }];
    expect(rule.check(doc({ items })).pass).toBe(true);
  });
});

describe("rule descriptions", () => {
  const labels: Record<string, string> = { gst: "GST", subtotal: "Subtotal", date: "Invoice date" };
  const label: FieldLabel = (field) => labels[field] ?? field;

  it("reads as a sentence built from the field labels", () => {
    expect(required<Doc>("date").describe(label)).toBe("Invoice date is present");
    expect(
      sumEquals<Doc>("subtotal", (d) => d.items.map((i) => i.amount), "the item amounts").describe(
        label,
      ),
    ).toBe("Subtotal equals the sum of the item amounts");
    expect(taxRate<Doc>("gst", "subtotal", 0.05).describe(label)).toBe("GST is 5% of the subtotal");
    expect(validDate<Doc>("date").describe(label)).toBe(
      "Invoice date is not in the future or more than a year old",
    );
    expect(lineItemAmounts<Doc>((d) => d.items).describe(label)).toBe(
      "Each line item's quantity × unit price equals its amount",
    );
  });

  it("lowercases a label mid-sentence but keeps acronyms", () => {
    expect(inSentence("Subtotal")).toBe("subtotal");
    expect(inSentence("GST")).toBe("GST");
    expect(inSentence("PO number")).toBe("PO number");
  });
});
