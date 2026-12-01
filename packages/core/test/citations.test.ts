import { describe, expect, it } from "vitest";
import { z } from "zod";
import { checkCitation, checkCitations, toPlainData, type ExtractedFields } from "../src/citations";
import { defineUseCase } from "../src/use-case";

const lines = [
  "Facture n° F-2026-042",
  "Date : 12 novembre 2026",
  "Fournisseur : Société Générale de Bureau",
  "Chaises ergonomiques 2 x 450,00 $ 900,00 $",
  "Sous-total 900,00 $",
  "Total 1 034,78 $",
];

describe("checkCitation", () => {
  it("accepts text that appears on the cited line, ignoring case and accents", () => {
    const cited = { value: "societe generale de bureau", lines: [3] };
    expect(checkCitation("vendorName", "text", cited, lines)).toBeNull();
  });

  it("accepts a number written in French format", () => {
    expect(checkCitation("total", "number", { value: 1034.78, lines: [6] }, lines)).toBeNull();
  });

  it("accepts a date written in words", () => {
    expect(checkCitation("date", "date", { value: "2026-11-12", lines: [2] }, lines)).toBeNull();
  });

  it("accepts a value found on any of several cited lines", () => {
    expect(checkCitation("total", "number", { value: 900, lines: [4, 5] }, lines)).toBeNull();
  });

  it("flags a value that doesn't appear on the cited line", () => {
    // The model reports 1 043,78 while the document says 1 034,78.
    expect(checkCitation("total", "number", { value: 1043.78, lines: [6] }, lines)).toEqual({
      field: "total",
      problem: "mismatch",
      detail: 'total "1043.78" does not appear on line 6',
    });
  });

  it("flags a correct value that cites the wrong line", () => {
    const issue = checkCitation("total", "number", { value: 1034.78, lines: [5] }, lines);
    expect(issue?.problem).toBe("mismatch");
  });

  it("flags a value with no citation", () => {
    const issue = checkCitation("total", "number", { value: 1034.78, lines: [] }, lines);
    expect(issue?.problem).toBe("missing");
  });

  it("flags line numbers out of range and more than 3 lines", () => {
    expect(checkCitation("t", "text", { value: "x", lines: [0] }, lines)?.problem).toBe(
      "invalid_line",
    );
    expect(checkCitation("t", "text", { value: "x", lines: [7] }, lines)?.problem).toBe(
      "invalid_line",
    );
    expect(checkCitation("t", "text", { value: "x", lines: [1, 2, 3, 4] }, lines)?.problem).toBe(
      "invalid_line",
    );
  });

  it("needs no citation for a null value", () => {
    expect(checkCitation("poNumber", "text", { value: null, lines: [] }, lines)).toBeNull();
  });
});

describe("checkCitations", () => {
  const useCase = defineUseCase({
    name: "test",
    schema: z.object({
      vendorName: z.string().nullable(),
      total: z.number().nullable(),
      items: z.array(z.object({ label: z.string().nullable(), amount: z.number().nullable() })),
    }),
    rules: [],
  });

  const fields: ExtractedFields = {
    vendorName: { value: "Société Générale de Bureau", lines: [3] },
    total: { value: 1034.78, lines: [6] },
    items: {
      value: [
        {
          label: { value: "Chaises ergonomiques", lines: [4] },
          amount: { value: 990, lines: [4] },
        },
      ],
      lines: [],
    },
  };

  it("checks every field and every line item sub-field", () => {
    expect(checkCitations(useCase, fields, lines)).toEqual([
      {
        field: "items[0].amount",
        problem: "mismatch",
        detail: 'items[0].amount "990" does not appear on line 4',
      },
    ]);
  });

  it("drops citations to give the plain data the rules check", () => {
    expect(toPlainData(fields)).toEqual({
      vendorName: "Société Générale de Bureau",
      total: 1034.78,
      items: [{ label: "Chaises ergonomiques", amount: 990 }],
    });
  });
});
