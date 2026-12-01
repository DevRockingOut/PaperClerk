import { describe, expect, it } from "vitest";
import { extractDates } from "../src/normalize/dates";
import { amountsEqual, extractNumbers, parseNumber } from "../src/normalize/numbers";
import { normalizeText } from "../src/normalize/text";

describe("normalizeText", () => {
  it("ignores case, accents and extra spaces", () => {
    expect(normalizeText("  Société   GÉNÉRALE\tInc. ")).toBe("societe generale inc.");
  });
});

describe("parseNumber", () => {
  it.each([
    ["1 250,00 $", 1250],
    ["1 250,00 $", 1250],
    ["1 250,00 $", 1250],
    ["$1,250.00", 1250],
    ["1.250,00 €", 1250],
    ["1250.5", 1250.5],
    ["12,50", 12.5],
    ["42", 42],
    ["1,234,567.89", 1234567.89],
    ["-15,00", -15],
    ["Total : 9,975 %", 9975],
  ])("%s → %d", (text, expected) => {
    expect(parseNumber(text)).toBe(expected);
  });

  it("returns null when there is no number", () => {
    expect(parseNumber("Total")).toBeNull();
  });
});

describe("extractNumbers", () => {
  it("reads French and English amounts on the same line", () => {
    const numbers = extractNumbers("Sous-total 1 250,00 $   Subtotal $1,250.00");
    expect(numbers).toContain(1250);
  });

  it("returns both readings of an ambiguous separator", () => {
    expect(extractNumbers("TVQ 9,975 %")).toEqual(expect.arrayContaining([9975, 9.975]));
  });

  it("also returns the pieces of a space-grouped number", () => {
    // "2 100,00" may be quantity 2 then price 100,00.
    expect(extractNumbers("Widget 2 100,00")).toEqual(expect.arrayContaining([2100, 2, 100]));
  });

  it("returns signed numbers with and without the sign", () => {
    expect(extractNumbers("Rabais -50,00")).toEqual(expect.arrayContaining([-50, 50]));
  });
});

describe("amountsEqual", () => {
  it("tolerates one cent", () => {
    expect(amountsEqual(10, 10.01)).toBe(true);
    expect(amountsEqual(0.1 + 0.2, 0.31)).toBe(true);
    expect(amountsEqual(10, 10.02)).toBe(false);
  });
});

describe("extractDates", () => {
  it.each([
    ["Date: 2026-11-12", ["2026-11-12"]],
    ["Date : 12 novembre 2026", ["2026-11-12"]],
    ["Le 1er décembre 2026", ["2026-12-01"]],
    ["Date: Nov 12, 2026", ["2026-11-12"]],
    ["Date: November 12th, 2026", ["2026-11-12"]],
    ["Échéance : 12 févr. 2026", ["2026-02-12"]],
  ])("%s", (line, expected) => {
    expect(extractDates(line)).toEqual(expected);
  });

  it("accepts both readings of an ambiguous numeric date", () => {
    expect(extractDates("12/11/2026")).toEqual(
      expect.arrayContaining(["2026-11-12", "2026-12-11"]),
    );
  });

  it("keeps only the valid reading when one is impossible", () => {
    expect(extractDates("25/11/2026")).toEqual(["2026-11-25"]);
  });

  it("rejects dates that don't exist", () => {
    expect(extractDates("2026-02-30")).toEqual([]);
  });
});
