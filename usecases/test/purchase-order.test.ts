import { checkCitations, runRules, score, toPlainData, type Cited } from "@paperclerk/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { purchaseOrder } from "../purchase-order";

// An English purchase order as numbered lines (line 1 is lines[0]).
const lines = [
  "PURCHASE ORDER PO-5512", // 1
  "Order date: Nov 20, 2026", // 2
  "Delivery: 2026-12-04", // 3
  "Buyer: Atelier Brossard", // 4
  "Supplier: Northwind Supplies Ltd.", // 5
  "Printer paper (box) 10 $42.00 $420.00", // 6
  "Subtotal $420.00", // 7
  "GST $21.00", // 8
  "QST $41.90", // 9
  "Total $482.90", // 10
];

const c = (value: Cited["value"], ...citedLines: number[]): Cited => ({
  value,
  lines: citedLines,
});

const fields = () => ({
  poNumber: c("PO-5512", 1),
  orderDate: c("2026-11-20", 2),
  deliveryDate: c("2026-12-04", 3),
  buyerName: c("Atelier Brossard", 4),
  supplierName: c("Northwind Supplies Ltd.", 5),
  currency: c(null),
  lineItems: {
    value: [
      {
        description: c("Printer paper (box)", 6),
        quantity: c(10, 6),
        unitPrice: c(42, 6),
        amount: c(420, 6),
      },
    ],
    lines: [],
  },
  subtotal: c(420, 7),
  gst: c(21, 8),
  qst: c(41.9, 9),
  total: c(482.9, 10),
});

function verify(extracted: ReturnType<typeof fields>) {
  const data = purchaseOrder.schema.parse(toPlainData(extracted));
  const checks = runRules(purchaseOrder.rules, data);
  return {
    ...score({
      schemaValid: true,
      checks,
      citationIssues: checkCitations(purchaseOrder, extracted, lines),
      attempts: 1,
      autoApproveAbove: purchaseOrder.autoApproveAbove,
    }),
    failed: checks.filter((check) => !check.pass).map((check) => check.id),
  };
}

describe("purchase order use case", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 30, 12));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("auto-approves a clean purchase order", () => {
    expect(verify(fields())).toEqual({ confidence: 1, route: "auto_approved", failed: [] });
  });

  it("only warns when the delivery date is missing", () => {
    expect(verify({ ...fields(), deliveryDate: c(null) })).toEqual({
      confidence: 0.9,
      route: "auto_approved",
      failed: ["warnIfMissing:deliveryDate"],
    });
  });

  it("fails when the supplier is missing", () => {
    const result = verify({ ...fields(), supplierName: c(null) });
    expect(result.route).toBe("failed");
    expect(result.failed).toEqual(["required:supplierName"]);
  });

  it("fails a total that doesn't add up", () => {
    const result = verify({ ...fields(), total: c(420, 7) });
    expect(result.route).toBe("failed");
    expect(result.failed).toEqual(["sumEquals:total"]);
  });

  it("warns when delivery is before the order date", () => {
    const result = verify({ ...fields(), deliveryDate: c("2026-11-01", 3) });
    expect(result.failed).toEqual(["deliveryDateNotBeforeOrderDate"]);
    expect(result.route).toBe("needs_review");
  });
});
