import { describe, expect, it } from "vitest";
import { z } from "zod";
import { extract } from "../src/extract";
import { FakeProvider } from "../src/llm/fake";
import { LlmOutputError, type LlmProvider } from "../src/llm/provider";
import type { Pricing } from "../src/pricing";
import type { Rule } from "../src/rules/engine";
import { required, sumEquals } from "../src/rules/helpers";
import { defineUseCase } from "../src/use-case";

const schema = z.object({
  vendor: z.string().nullable(),
  subtotal: z.number().nullable(),
  tax: z.number().nullable(),
  total: z.number().nullable(),
});
type Bill = z.infer<typeof schema>;
const rules: Rule<Bill>[] = [
  required("vendor"),
  sumEquals("total", (d) => [d.subtotal, d.tax ?? 0], "subtotal + tax"),
];
const useCase = defineUseCase({ name: "bill", schema, rules });

const lines = ["Quincaillerie Rive-Sud", "Sous-total 100,00 $", "Taxes 14,98 $", "Total 114,98 $"];

const answer = (overrides: Record<string, unknown> = {}) => ({
  vendor: { value: "Quincaillerie Rive-Sud", lines: [1] },
  subtotal: { value: 100, lines: [2] },
  tax: { value: 14.98, lines: [3] },
  total: { value: 114.98, lines: [4] },
  ...overrides,
});

const pricing: Pricing = {
  source: "test",
  checkedOn: "2026-11-30",
  models: { "claude-test": { inputPerMTok: 2, outputPerMTok: 10 } },
};

const run = (provider: LlmProvider) => extract({ useCase, lines, provider, pricing });

describe("extract", () => {
  it("auto-approves a clean first answer", async () => {
    const result = await run(new FakeProvider([answer()]));
    expect(result).toMatchObject({
      confidence: 1,
      route: "auto_approved",
      attempts: 1,
      model: "fake",
      error: null,
      citationIssues: [],
      usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
    });
    expect(result.fields?.total).toEqual({ value: 114.98, lines: [4] });
    expect(result.checks.every((check) => check.pass)).toBe(true);
    expect(result.promptVersion).toMatch(/\S/);
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("retries once with the validation error in the prompt, and charges the retry", async () => {
    const fake = new FakeProvider([answer({ total: { value: "114,98 $", lines: [4] } }), answer()]);
    const result = await run(fake);

    expect(result.attempts).toBe(2);
    expect(result.confidence).toBe(0.9);
    expect(result.route).toBe("auto_approved");
    expect(fake.prompts[0]).not.toContain("previous answer");
    expect(fake.prompts[1]).toContain("Your previous answer was rejected");
    expect(fake.prompts[1]).toContain("total");
  });

  it("fails when the answer still doesn't match the schema after the retry", async () => {
    const bad = answer({ vendor: undefined });
    const result = await run(new FakeProvider([bad, bad]));
    expect(result).toMatchObject({ route: "failed", fields: null, attempts: 2, checks: [] });
    expect(result.error).toContain("vendor");
  });

  it("routes a total that doesn't add up to failed", async () => {
    const result = await run(new FakeProvider([answer({ total: { value: 150, lines: [4] } })]));
    expect(result.route).toBe("failed");
  });

  it("sends a bad citation to review", async () => {
    const result = await run(new FakeProvider([answer({ tax: { value: 14.98, lines: [2] } })]));
    expect(result.citationIssues).toHaveLength(1);
    expect(result).toMatchObject({ confidence: 0.75, route: "needs_review" });
  });

  it("retries after unusable model output and adds up tokens and cost from both calls", async () => {
    let calls = 0;
    const provider: LlmProvider = {
      extract: () => {
        calls += 1;
        const usage = { inputTokens: 1_000, outputTokens: 200 };
        if (calls === 1) {
          return Promise.reject(new LlmOutputError("The model refused", "claude-test", usage));
        }
        return Promise.resolve({ data: answer(), model: "claude-test", usage });
      },
    };
    const result = await run(provider);
    expect(result.attempts).toBe(2);
    expect(result.model).toBe("claude-test");
    expect(result.usage.inputTokens).toBe(2_000);
    expect(result.usage.outputTokens).toBe(400);
    expect(result.usage.costUsd).toBeCloseTo(0.008, 10);
  });

  it("lets other provider errors (network, auth) propagate", async () => {
    const provider: LlmProvider = { extract: () => Promise.reject(new Error("connection reset")) };
    await expect(run(provider)).rejects.toThrow("connection reset");
  });
});
