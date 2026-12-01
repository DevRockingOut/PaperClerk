import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { costUsd, pricingSchema, type Pricing } from "../src/pricing";

const pricing: Pricing = {
  source: "test",
  checkedOn: "2026-11-30",
  models: { "claude-sonnet-5-5": { inputPerMTok: 2, outputPerMTok: 10 } },
};

describe("costUsd", () => {
  it("multiplies tokens by the per-million prices", () => {
    expect(
      costUsd({ inputTokens: 1_500, outputTokens: 400 }, "claude-sonnet-5-5", pricing),
    ).toBeCloseTo(0.007, 10);
  });

  it("throws for a model with no price", () => {
    expect(() => costUsd({ inputTokens: 1, outputTokens: 1 }, "unknown-model", pricing)).toThrow(
      'No price for model "unknown-model"',
    );
  });

  it("costs nothing without tokens, even for an unpriced model", () => {
    expect(costUsd({ inputTokens: 0, outputTokens: 0 }, "fake", pricing)).toBe(0);
  });
});

describe("config/pricing.json", () => {
  it("matches the schema and prices the default model", async () => {
    const raw = await readFile(new URL("../../../config/pricing.json", import.meta.url), "utf8");
    const config = pricingSchema.parse(JSON.parse(raw));
    expect(config.models["claude-sonnet-5-5"]).toBeDefined();
  });
});
