import { describe, expect, it } from "vitest";
import type { Extraction, ExtractedFields, FieldSpec } from "../src/api/types";
import {
  changedFields,
  checkField,
  citedLines,
  editedFields,
  fieldIssues,
  parseFormValues,
  plainValues,
  toFormValues,
  withoutEdited,
  worstSeverity,
  type FieldIssue,
} from "../src/lib/review-form";

const FIELDS: FieldSpec[] = [
  { name: "invoiceNumber", label: "Invoice number", kind: "text", warnIfMissing: false },
  { name: "invoiceDate", label: "Invoice date", kind: "date", warnIfMissing: false },
  { name: "poNumber", label: "PO number", kind: "text", warnIfMissing: true },
  {
    name: "lineItems",
    label: "Line items",
    kind: "items",
    warnIfMissing: false,
    itemFields: [
      { name: "description", label: "Description", kind: "text" },
      { name: "amount", label: "Amount", kind: "number" },
    ],
  },
  { name: "total", label: "Total", kind: "number", warnIfMissing: false },
];

const EXTRACTED: ExtractedFields = {
  invoiceNumber: { value: "F-001", lines: [2] },
  invoiceDate: { value: "2026-11-12", lines: [3] },
  poNumber: { value: null, lines: [] },
  lineItems: {
    value: [
      { description: { value: "Design", lines: [8] }, amount: { value: 100, lines: [8, 9] } },
    ],
    lines: [],
  },
  total: { value: 114.98, lines: [12] },
};

function extraction(overrides: Partial<Extraction>): Extraction {
  return {
    fields: EXTRACTED,
    checks: [],
    citationIssues: [],
    confidence: 1,
    route: "auto_approved",
    model: "fake",
    promptVersion: "1",
    usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
    latencyMs: 0,
    attempts: 1,
    ...overrides,
  };
}

describe("checkField", () => {
  const names = new Set(FIELDS.map((f) => f.name));

  it("reads the field from <rule>:<field> ids", () => {
    expect(checkField("sumEquals:total", names)).toBe("total");
    expect(checkField("warnIfMissing:poNumber", names)).toBe("poNumber");
  });

  it("maps lineItemAmounts to the line items", () => {
    expect(checkField("lineItemAmounts", names)).toBe("lineItems");
  });

  it("returns null for rules that name no known field", () => {
    expect(checkField("dueDateNotBeforeInvoiceDate", names)).toBeNull();
    expect(checkField("taxRate:gst", names)).toBeNull();
  });
});

describe("fieldIssues", () => {
  it("flags citation issues and failed checks, but not passed ones", () => {
    const issues = fieldIssues(
      extraction({
        checks: [
          { id: "sumEquals:total", severity: "error", pass: false, detail: "off by 1.00" },
          { id: "required:invoiceNumber", severity: "error", pass: true, detail: "present" },
          { id: "dueDateNotBeforeInvoiceDate", severity: "warning", pass: false, detail: "x" },
        ],
        citationIssues: [
          { field: "lineItems[0].amount", problem: "mismatch", detail: "100 not on line 8" },
        ],
      }),
      FIELDS,
    );
    expect([...issues.keys()].sort()).toEqual(["lineItems[0].amount", "total"]);
    expect(issues.get("total")).toEqual([{ detail: "off by 1.00", severity: "error" }]);
    expect(issues.get("lineItems[0].amount")).toEqual([
      { detail: "100 not on line 8", severity: "warning" },
    ]);
  });

  it("is empty without an extraction", () => {
    expect(fieldIssues(null, FIELDS).size).toBe(0);
  });
});

describe("citedLines", () => {
  it("finds scalar and line-item cell citations", () => {
    expect(citedLines(EXTRACTED, "total")).toEqual([12]);
    expect(citedLines(EXTRACTED, "lineItems[0].amount")).toEqual([8, 9]);
  });

  it("merges a line item's cell citations for the whole row", () => {
    expect(citedLines(EXTRACTED, "lineItems[0]")).toEqual([8, 9]);
  });

  it("returns [] for unknown paths and the list itself", () => {
    expect(citedLines(EXTRACTED, "lineItems[3].amount")).toEqual([]);
    expect(citedLines(EXTRACTED, "lineItems")).toEqual([]);
    expect(citedLines({}, "total")).toEqual([]);
  });
});

describe("form values", () => {
  const extracted = plainValues(EXTRACTED);

  it("round-trips unchanged values, so nothing is sent", () => {
    const { values, errors } = parseFormValues(FIELDS, toFormValues(FIELDS, extracted));
    expect(errors.size).toBe(0);
    expect(changedFields(extracted, values)).toEqual({});
  });

  it("parses edits: decimal comma, empty text as null, bad numbers as errors", () => {
    const form = toFormValues(FIELDS, extracted);
    form.total = "115,98";
    form.invoiceNumber = "  ";
    form.lineItems = [{ description: "Design", amount: "abc" }];
    const { values, errors } = parseFormValues(FIELDS, form);
    expect(values.total).toBe(115.98);
    expect(values.invoiceNumber).toBeNull();
    expect(errors.get("lineItems[0].amount")).toBe("Not a number");
  });

  it("sends only changed fields, with the whole line-item list when a cell changed", () => {
    const form = toFormValues(FIELDS, extracted);
    form.poNumber = "PO-7";
    form.lineItems = [{ description: "Design work", amount: "100" }];
    const { values } = parseFormValues(FIELDS, form);
    expect(changedFields(extracted, values)).toEqual({
      poNumber: "PO-7",
      lineItems: [{ description: "Design work", amount: 100 }],
    });
  });

  it("ignores key order inside line items (jsonb reorders keys)", () => {
    const reordered = { ...extracted, lineItems: [{ amount: 100, description: "Design" }] };
    const { values } = parseFormValues(FIELDS, toFormValues(FIELDS, extracted));
    expect(changedFields(reordered, values)).toEqual({});
  });

  it("sends every field when the extraction has none", () => {
    const { values } = parseFormValues(FIELDS, toFormValues(FIELDS, {}));
    expect(Object.keys(changedFields({}, values))).toEqual(FIELDS.map((f) => f.name));
  });
});

describe("edited fields", () => {
  const extracted = plainValues(EXTRACTED);

  it("marks a filled-in missing value as edited, so its old warning is dropped", () => {
    const form = toFormValues(FIELDS, extracted);
    form.poNumber = "PO-123";
    const { values } = parseFormValues(FIELDS, form);
    const edited = editedFields(extracted, values);
    expect([...edited]).toEqual(["poNumber"]);

    const issues = new Map<string, FieldIssue[]>([
      ["poNumber", [{ detail: "poNumber is usually present but is missing", severity: "warning" }]],
      ["total", [{ detail: "off by 1.00", severity: "error" }]],
    ]);
    expect([...withoutEdited(issues, edited).keys()]).toEqual(["total"]);
  });

  it("drops cell problems when their line items were edited", () => {
    const issues = new Map<string, FieldIssue[]>([
      ["lineItems[0].amount", [{ detail: "100 not on line 8", severity: "warning" }]],
    ]);
    expect(withoutEdited(issues, new Set(["lineItems"])).size).toBe(0);
  });

  it("doesn't mark untouched blank fields as edited when the extraction lacks them", () => {
    const { values } = parseFormValues(FIELDS, toFormValues(FIELDS, {}));
    expect(editedFields({}, values).size).toBe(0);
  });
});

describe("worstSeverity", () => {
  it("highlights a field red when any of its issues is an error", () => {
    expect(
      worstSeverity([
        { detail: "not on line 21", severity: "warning" },
        { detail: "sum is off", severity: "error" },
      ]),
    ).toBe("error");
    expect(worstSeverity([{ detail: "not on line 21", severity: "warning" }])).toBe("warning");
    expect(worstSeverity([])).toBeNull();
  });
});
