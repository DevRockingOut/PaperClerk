import {
  checkCitations,
  runRules,
  score,
  toPlainData,
  type Cited,
  type ExtractedFields,
  type UseCase,
} from "@paperclerk/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoice } from "../invoice";

// A Quebec invoice as numbered lines (line 1 is lines[0]).
const lines = [
  "Bureautique Laval inc.", // 1
  "FACTURE n° F-2026-042", // 2
  "Date : 12 novembre 2026", // 3
  "Échéance : 12 décembre 2026", // 4
  "Client : Atelier Brossard", // 5
  "Bon de commande : BC-7781", // 6
  "Chaise ergonomique 2 450,00 $ 900,00 $", // 7
  "Lampe de bureau 3 25,50 $ 76,50 $", // 8
  "Sous-total 976,50 $", // 9
  "TPS (5 %) 48,83 $", // 10
  "TVQ (9,975 %) 97,41 $", // 11
  "Total 1 122,74 $", // 12
];

const c = (value: Cited["value"], ...citedLines: number[]): Cited => ({
  value,
  lines: citedLines,
});

const cleanFields = (): ExtractedFields => ({
  invoiceNumber: c("F-2026-042", 2),
  invoiceDate: c("2026-11-12", 3),
  dueDate: c("2026-12-12", 4),
  vendorName: c("Bureautique Laval inc.", 1),
  clientName: c("Atelier Brossard", 5),
  poNumber: c("BC-7781", 6),
  currency: c(null),
  lineItems: {
    value: [
      {
        description: c("Chaise ergonomique", 7),
        quantity: c(2, 7),
        unitPrice: c(450, 7),
        amount: c(900, 7),
      },
      {
        description: c("Lampe de bureau", 8),
        quantity: c(3, 8),
        unitPrice: c(25.5, 8),
        amount: c(76.5, 8),
      },
    ],
    lines: [],
  },
  subtotal: c(976.5, 9),
  gst: c(48.83, 10),
  qst: c(97.41, 11),
  total: c(1122.74, 12),
});

/** The Phase 2 pipeline minus the model call: validate, check rules and citations, score. */
function verify(useCase: UseCase, fields: ExtractedFields, attempts = 1) {
  const parsed = useCase.schema.safeParse(toPlainData(fields));
  const checks = parsed.success ? runRules(useCase.rules, parsed.data) : [];
  const citationIssues = checkCitations(useCase, fields, lines);
  const result = score({
    schemaValid: parsed.success,
    checks,
    citationIssues,
    attempts,
    autoApproveAbove: useCase.autoApproveAbove,
  });
  const failed = checks.filter((check) => !check.pass).map((check) => check.id);
  return { ...result, failed, citationIssues };
}

describe("invoice use case", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 30, 12));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("auto-approves a clean invoice", () => {
    expect(verify(invoice, cleanFields())).toEqual({
      confidence: 1,
      route: "auto_approved",
      failed: [],
      citationIssues: [],
    });
  });

  it("fails a doctored total even when the citation matches the document", () => {
    // Fake-sale case 1: the document itself is wrong. Total printed as
    // 1 222,74 $ instead of 976,50 + 48,83 + 97,41 = 1 122,74 $.
    const doctored = [...lines];
    doctored[11] = "Total 1 222,74 $";
    const fields = { ...cleanFields(), total: c(1222.74, 12) };
    const parsed = invoice.schema.parse(toPlainData(fields));
    const checks = runRules(invoice.rules, parsed);
    const result = score({
      schemaValid: true,
      checks,
      citationIssues: checkCitations(invoice, fields, doctored),
      attempts: 1,
      autoApproveAbove: invoice.autoApproveAbove,
    });
    expect(result.route).toBe("failed");
    expect(checks.find((check) => check.id === "sumEquals:total")).toEqual({
      id: "sumEquals:total",
      severity: "error",
      pass: false,
      detail: "total is 1222.74, but subtotal + GST + QST add up to 1122.74",
    });
  });

  it("refuses to auto-approve when an extracted value contradicts its cited line", () => {
    // Fake-sale case 2: the document is fine but the extraction isn't.
    // The vendor name no rule checks is swapped, so only the citation catches it.
    const fields = { ...cleanFields(), vendorName: c("Bureautique Montréal inc.", 1) };
    const result = verify(invoice, fields);
    expect(result.failed).toEqual([]);
    expect(result.citationIssues.map((issue) => issue.field)).toEqual(["vendorName"]);
    expect(result).toMatchObject({ confidence: 0.75, route: "needs_review" });
  });

  it("fails a wrong tax amount", () => {
    const fields = { ...cleanFields(), gst: c(68.36, 10) };
    const result = verify(invoice, fields);
    expect(result.route).toBe("failed");
    expect(result.failed).toContain("taxRate:gst");
  });

  it("fails when line items don't add up to the subtotal", () => {
    const fields = cleanFields();
    fields.subtotal = c(967.5, 9);
    expect(verify(invoice, fields).failed).toContain("sumEquals:subtotal");
  });

  it("fails when a required field is missing", () => {
    const fields = { ...cleanFields(), invoiceNumber: c(null) };
    const result = verify(invoice, fields);
    expect(result.route).toBe("failed");
    expect(result.failed).toEqual(["required:invoiceNumber"]);
  });

  it("only warns when the PO number is missing", () => {
    const fields = { ...cleanFields(), poNumber: c(null) };
    expect(verify(invoice, fields)).toMatchObject({
      confidence: 0.9,
      route: "auto_approved",
      failed: ["warnIfMissing:poNumber"],
    });
  });

  it("warns when the due date is before the invoice date", () => {
    const fields = { ...cleanFields(), dueDate: c("2026-11-01", 4) };
    const result = verify(invoice, fields);
    expect(result.failed).toEqual(["dueDateNotBeforeInvoiceDate"]);
    expect(result.route).toBe("needs_review");
  });

  it("warns when a line item's quantity × unit price doesn't match its amount", () => {
    const fields = cleanFields();
    const items = (fields.lineItems as { value: Record<string, Cited>[] }).value;
    const first = items[0];
    if (first) items[0] = { ...first, quantity: c(3, 7) };
    expect(verify(invoice, fields).failed).toEqual(["lineItemAmounts"]);
  });

  it("fails when the output doesn't match the schema", () => {
    const fields = { ...cleanFields(), invoiceDate: c("12 novembre 2026", 3) };
    expect(verify(invoice, fields, 2).route).toBe("failed");
  });
});
