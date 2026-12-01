import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pricingSchema, summarize, type DocumentResult } from "@paperclerk/core";
import { loadUseCase } from "@paperclerk/usecases";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fakeProviderFor, loadEvalCases, runEval } from "../lib/eval";

const ROOT = resolve(import.meta.dirname, "../..");

// The saved answers in evals/invoice/ are correct except for four deliberate
// mistakes (see FAKE_MISTAKES in generate-invoices.ts). These are the exact
// numbers they must produce.
describe("offline eval on evals/invoice", () => {
  let documents: DocumentResult[];

  beforeAll(async () => {
    // validDate compares invoice dates with today; pin it to when the set was made.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-01T12:00:00Z") });
    const useCase = await loadUseCase("invoice");
    const pricing = pricingSchema.parse(
      JSON.parse(await readFile(join(ROOT, "config/pricing.json"), "utf8")),
    );
    const cases = await loadEvalCases(useCase, join(ROOT, "evals"));
    documents = await runEval({ useCase, cases, providerFor: fakeProviderFor, pricing });
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  const byName = (name: string) => documents.find((d) => d.document === `invoice/${name}`);
  const wrongFields = (name: string) =>
    Object.entries(byName(name)?.fields ?? {})
      .filter(([, f]) => !f.correct)
      .map(([field]) => field);

  it("finds the 20 synthetic invoices", () => {
    expect(documents).toHaveLength(20);
  });

  it("produces the expected metrics", () => {
    const summary = summarize(
      [
        "invoiceNumber",
        "invoiceDate",
        "dueDate",
        "vendorName",
        "clientName",
        "poNumber",
        "currency",
        "lineItems",
        "subtotal",
        "gst",
        "qst",
        "total",
      ],
      documents,
    );
    expect(summary.fieldAccuracy.invoiceDate).toEqual({ count: 19, total: 20, rate: 0.95 });
    expect(summary.fieldAccuracy.poNumber).toEqual({ count: 19, total: 20, rate: 0.95 });
    expect(summary.fieldAccuracy.total).toEqual({ count: 19, total: 20, rate: 0.95 });
    expect(summary.fieldAccuracy.lineItems).toEqual({ count: 20, total: 20, rate: 1 });
    expect(summary.overallAccuracy).toEqual({ count: 237, total: 240, rate: 237 / 240 });
    expect(summary.allFieldsCorrect).toEqual({ count: 17, total: 20, rate: 0.85 });
    expect(summary.routeMatched).toEqual({ count: 17, total: 20, rate: 0.85 });
    expect(summary.autoApproved).toEqual({ count: 15, total: 20, rate: 0.75 });
    expect(summary.autoApprovePrecision).toEqual({ count: 14, total: 15, rate: 14 / 15 });
    expect(summary.totalCostUsd).toBe(0);
  });

  it("routes the two wrong-total invoices to failed", () => {
    expect(byName("007.pdf")).toMatchObject({ route: "failed", expectedRoute: "failed" });
    expect(byName("014.pdf")).toMatchObject({ route: "failed", expectedRoute: "failed" });
    expect(wrongFields("007.pdf")).toEqual([]);
  });

  it("catches each deliberate mistake the way the pipeline should", () => {
    // Date off by a day: wrong field, and its citation no longer matches.
    expect(wrongFields("004.pdf")).toEqual(["invoiceDate"]);
    expect(byName("004.pdf")?.route).toBe("needs_review");
    // Total off by $1: the sum check fails.
    expect(wrongFields("009.pdf")).toEqual(["total"]);
    expect(byName("009.pdf")?.route).toBe("failed");
    // Right values, wrong line: only the citation check notices.
    expect(wrongFields("012.pdf")).toEqual([]);
    expect(byName("012.pdf")).toMatchObject({ route: "needs_review", confidence: 0.75 });
    // A dropped PO number costs only a warning, so it slips through auto-approval.
    expect(wrongFields("018.pdf")).toEqual(["poNumber"]);
    expect(byName("018.pdf")).toMatchObject({ route: "auto_approved", confidence: 0.9 });
  });
});
