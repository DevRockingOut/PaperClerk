import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { Rule } from "../src/rules/engine";
import { required } from "../src/rules/helpers";
import {
  autoLabel,
  DEFAULT_AUTO_APPROVE_ABOVE,
  defineUseCase,
  describeRules,
} from "../src/use-case";

const schema = z.object({
  number: z.string().nullable(),
  date: z.iso.date().nullable(),
  reference: z.string().nullable().meta({ warnIfMissing: true, label: "PO reference" }),
  total: z.number().nullable(),
  items: z.array(z.object({ label: z.string().nullable(), unitPrice: z.number().nullable() })),
});

describe("defineUseCase", () => {
  const rules: Rule<z.infer<typeof schema>>[] = [required("number")];
  const useCase = defineUseCase({ name: "test", schema, rules });

  it("defaults the auto-approve threshold to 0.90", () => {
    expect(useCase.autoApproveAbove).toBe(DEFAULT_AUTO_APPROVE_ABOVE);
    expect(DEFAULT_AUTO_APPROVE_ABOVE).toBe(0.9);
  });

  it("reads each field's kind, label and warnIfMissing mark from the schema", () => {
    expect(useCase.fields).toEqual([
      { name: "number", label: "Number", kind: "text", warnIfMissing: false },
      { name: "date", label: "Date", kind: "date", warnIfMissing: false },
      { name: "reference", label: "PO reference", kind: "text", warnIfMissing: true },
      { name: "total", label: "Total", kind: "number", warnIfMissing: false },
      {
        name: "items",
        label: "Items",
        kind: "items",
        warnIfMissing: false,
        itemFields: [
          { name: "label", label: "Label", kind: "text" },
          { name: "unitPrice", label: "Unit price", kind: "number" },
        ],
      },
    ]);
  });

  it("describes each rule with the fields' labels", () => {
    expect(describeRules(useCase)).toEqual([
      { id: "required:number", severity: "error", description: "Number is present" },
      {
        id: "warnIfMissing:reference",
        severity: "warning",
        description: "PO reference is present (it usually is)",
      },
    ]);
  });

  it("adds a warning rule for each warnIfMissing field", () => {
    expect(useCase.rules.map((r) => r.id)).toEqual(["required:number", "warnIfMissing:reference"]);
    const rule = useCase.rules[1];
    const data = { number: "1", date: null, reference: null, total: null, items: [] };
    expect(rule?.severity).toBe("warning");
    expect(rule?.check(data).pass).toBe(false);
    expect(rule?.check({ ...data, reference: "PO-1" }).pass).toBe(true);
  });

  it("rejects unsupported schema types", () => {
    expect(() =>
      defineUseCase({ name: "bad", schema: z.object({ paid: z.boolean() }), rules: [] }),
    ).toThrow(/Unsupported schema type at "paid"/);
  });

  it("rejects a threshold outside 0..1", () => {
    expect(() => defineUseCase({ name: "bad", schema, rules: [], autoApproveAbove: 1.5 })).toThrow(
      /between 0 and 1/,
    );
  });
});

describe("autoLabel", () => {
  it("turns a camelCase name into words", () => {
    expect(autoLabel("invoiceNumber")).toBe("Invoice number");
    expect(autoLabel("total")).toBe("Total");
    expect(autoLabel("lineItems")).toBe("Line items");
  });
});
