import { describe, expect, it } from "vitest";
import { z } from "zod";
import { compareFields, valuesMatch } from "../src/eval/compare";
import { percentile, summarize } from "../src/eval/metrics";
import { evaluateDocument, parseExpected } from "../src/eval/run";
import type { DocumentResult } from "../src/eval/schema";
import { FakeProvider } from "../src/llm/fake";
import type { Pricing } from "../src/pricing";
import type { Rule } from "../src/rules/engine";
import { sumEquals } from "../src/rules/helpers";
import { defineUseCase } from "../src/use-case";

const schema = z.object({
  vendor: z.string().nullable(),
  date: z.iso.date().nullable(),
  total: z.number().nullable(),
  items: z.array(z.object({ label: z.string().nullable(), amount: z.number().nullable() })),
});
type Bill = z.infer<typeof schema>;
const rules: Rule<Bill>[] = [
  sumEquals("total", (d) => d.items.map((i) => i.amount), "the item amounts"),
];
const useCase = defineUseCase({ name: "bill", schema, rules });

const expected: Bill = {
  vendor: "Café Ondine",
  date: "2026-11-12",
  total: 1250,
  items: [
    { label: "Papier", amount: 1000 },
    { label: "Encre", amount: 250 },
  ],
};

describe("valuesMatch", () => {
  it("ignores case, accents and extra spaces in text", () => {
    expect(valuesMatch("text", "Café  Ondine", "CAFE ondine")).toBe(true);
    expect(valuesMatch("text", "Café Ondine", "Café Ondine inc.")).toBe(false);
  });

  it("accepts numbers within one cent", () => {
    expect(valuesMatch("number", 1250, 1250.01)).toBe(true);
    expect(valuesMatch("number", 1250, 1250.02)).toBe(false);
  });

  it("needs the same calendar date", () => {
    expect(valuesMatch("date", "2026-11-12", "2026-11-12")).toBe(true);
    expect(valuesMatch("date", "2026-11-12", "2026-11-13")).toBe(false);
  });

  it("matches null only with null", () => {
    expect(valuesMatch("text", null, null)).toBe(true);
    expect(valuesMatch("text", null, "x")).toBe(false);
    expect(valuesMatch("number", 0, null)).toBe(false);
  });
});

describe("compareFields", () => {
  it("marks each field and keeps both values", () => {
    const result = compareFields(useCase, expected, { ...expected, total: 1251 });
    expect(result.vendor).toEqual({
      correct: true,
      expected: "Café Ondine",
      actual: "Café Ondine",
    });
    expect(result.total).toEqual({ correct: false, expected: 1250, actual: 1251 });
    expect(result.items?.correct).toBe(true);
  });

  it("needs the same number of line items, matching in order", () => {
    const [first, second] = expected.items;
    const fewer = compareFields(useCase, expected, { ...expected, items: [first] });
    const swapped = compareFields(useCase, expected, { ...expected, items: [second, first] });
    const wrongItem = compareFields(useCase, expected, {
      ...expected,
      items: [first, { label: "Encre", amount: 25 }],
    });
    expect(fewer.items?.correct).toBe(false);
    expect(swapped.items?.correct).toBe(false);
    expect(wrongItem.items?.correct).toBe(false);
  });

  it("counts every field as wrong when the extraction failed", () => {
    const result = compareFields(useCase, { ...expected, vendor: null }, null);
    expect(Object.values(result).map((r) => r.correct)).toEqual([false, false, false, false]);
  });
});

describe("percentile", () => {
  it("uses the nearest rank", () => {
    const values = [5, 1, 4, 2, 3, 10, 7, 6, 9, 8];
    expect(percentile(values, 50)).toBe(5);
    expect(percentile(values, 95)).toBe(10);
    expect(percentile([], 50)).toBe(0);
  });
});

function result(overrides: Partial<DocumentResult> & { wrong?: string[] }): DocumentResult {
  const { wrong = [], ...rest } = overrides;
  const fields = Object.fromEntries(
    ["vendor", "total"].map((name) => [
      name,
      { correct: !wrong.includes(name), expected: 1, actual: 1 },
    ]),
  );
  return {
    document: "doc",
    fields,
    route: "auto_approved",
    expectedRoute: null,
    confidence: 1,
    costUsd: 0.01,
    latencyMs: 1000,
    attempts: 1,
    ...rest,
  };
}

describe("summarize", () => {
  it("computes accuracy, routes, precision, cost and timing", () => {
    const summary = summarize(
      ["vendor", "total"],
      [
        result({ latencyMs: 1000 }),
        result({ wrong: ["total"], latencyMs: 2000 }), // auto-approved but wrong
        result({ route: "needs_review", wrong: ["vendor", "total"], latencyMs: 3000 }),
        result({ route: "failed", expectedRoute: "failed", latencyMs: 4000, costUsd: 0.03 }),
      ],
    );
    expect(summary.documents).toBe(4);
    expect(summary.fieldAccuracy).toEqual({
      vendor: { count: 3, total: 4, rate: 0.75 },
      total: { count: 2, total: 4, rate: 0.5 },
    });
    expect(summary.overallAccuracy).toEqual({ count: 5, total: 8, rate: 0.625 });
    expect(summary.allFieldsCorrect).toEqual({ count: 2, total: 4, rate: 0.5 });
    expect(summary.routeMatched).toEqual({ count: 1, total: 1, rate: 1 });
    expect(summary.autoApproved).toEqual({ count: 2, total: 4, rate: 0.5 });
    expect(summary.autoApprovePrecision).toEqual({ count: 1, total: 2, rate: 0.5 });
    expect(summary.totalCostUsd).toBeCloseTo(0.06);
    expect(summary.costPerDocumentUsd).toBeCloseTo(0.015);
    expect(summary.p50Ms).toBe(2000);
    expect(summary.p95Ms).toBe(4000);
  });

  it("reports no precision when nothing was auto-approved", () => {
    const summary = summarize(["vendor"], [result({ route: "needs_review" })]);
    expect(summary.autoApprovePrecision).toEqual({ count: 0, total: 0, rate: null });
    expect(summary.routeMatched.rate).toBeNull();
  });
});

describe("parseExpected", () => {
  it("validates the fields against the use case", () => {
    expect(parseExpected(useCase, { expectedRoute: "failed", fields: expected })).toEqual({
      expectedRoute: "failed",
      fields: expected,
    });
    expect(parseExpected(useCase, { fields: expected }).expectedRoute).toBeNull();
    expect(() => parseExpected(useCase, { fields: { ...expected, total: "1250" } })).toThrow(
      /doesn't match "bill"/,
    );
    expect(() => parseExpected(useCase, { expectedRoute: "maybe", fields: expected })).toThrow(
      /Invalid answer file/,
    );
  });
});

describe("evaluateDocument", () => {
  const pricing: Pricing = { source: "test", checkedOn: "2026-11-30", models: {} };
  const lines = [
    "Café Ondine",
    "12 novembre 2026",
    "Papier 1 000,00",
    "Encre 250,00",
    "Total 1 250,00",
  ];
  const answer = {
    vendor: { value: "Café Ondine", lines: [1] },
    date: { value: "2026-11-12", lines: [2] },
    total: { value: 1250, lines: [5] },
    items: {
      value: [
        { label: { value: "Papier", lines: [3] }, amount: { value: 1000, lines: [3] } },
        { label: { value: "Encre", lines: [4] }, amount: { value: 250, lines: [4] } },
      ],
      lines: [],
    },
  };

  it("runs the pipeline and grades the plain values", async () => {
    const graded = await evaluateDocument({
      useCase,
      document: "bill/001.txt",
      lines,
      expected: { expectedRoute: "auto_approved", fields: expected },
      provider: new FakeProvider([answer]),
      pricing,
    });
    expect(graded).toMatchObject({
      document: "bill/001.txt",
      route: "auto_approved",
      expectedRoute: "auto_approved",
      confidence: 1,
      attempts: 1,
      costUsd: 0,
    });
    expect(Object.values(graded.fields).every((f) => f.correct)).toBe(true);
  });

  it("grades a schema failure as all wrong", async () => {
    const graded = await evaluateDocument({
      useCase,
      document: "bill/001.txt",
      lines,
      expected: { expectedRoute: null, fields: expected },
      provider: new FakeProvider([{ nope: 1 }, { nope: 2 }]),
      pricing,
    });
    expect(graded.route).toBe("failed");
    expect(graded.attempts).toBe(2);
    expect(Object.values(graded.fields).some((f) => f.correct)).toBe(false);
  });
});
