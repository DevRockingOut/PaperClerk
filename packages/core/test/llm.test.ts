import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AnthropicProvider } from "../src/llm/anthropic";
import { FakeProvider } from "../src/llm/fake";
import { buildPrompt, PROMPT_VERSION } from "../src/llm/prompt";
import { LlmOutputError } from "../src/llm/provider";
import { citedSchema, toJsonSchema } from "../src/llm/schema";
import { defineUseCase } from "../src/use-case";

const useCase = defineUseCase({
  name: "receipt",
  schema: z.object({
    store: z.string().nullable(),
    date: z.iso.date().nullable(),
    items: z.array(z.object({ name: z.string().nullable(), price: z.number().nullable() })),
  }),
  rules: [],
});

const valid = {
  store: { value: "Café Rond", lines: [1] },
  date: { value: null, lines: [] },
  items: {
    value: [{ name: { value: "Latte", lines: [2] }, price: { value: 4.5, lines: [2] } }],
    lines: [],
  },
};

describe("citedSchema", () => {
  const schema = citedSchema(useCase);

  it("accepts every field as { value, lines }, items citing each sub-field", () => {
    expect(schema.safeParse(valid).success).toBe(true);
  });

  it("rejects a missing field, a non-ISO date and more than 3 cited lines", () => {
    const missing: Record<string, unknown> = { ...valid };
    delete missing.store;
    expect(schema.safeParse(missing).success).toBe(false);
    expect(schema.safeParse({ ...valid, date: { value: "12/11/2026", lines: [3] } }).success).toBe(
      false,
    );
    expect(schema.safeParse({ ...valid, store: { value: "x", lines: [1, 2, 3, 4] } }).success).toBe(
      false,
    );
  });

  it("converts to a closed JSON Schema with every property required", () => {
    const json = toJsonSchema(schema);
    expect(json).toMatchObject({
      type: "object",
      required: ["store", "date", "items"],
      additionalProperties: false,
    });
    const date = JSON.stringify((json.properties as Record<string, unknown>).date);
    expect(date).toContain('"format":"date"');
    expect(date).not.toContain("pattern");
  });
});

describe("buildPrompt", () => {
  it("lists the fields and numbers the document lines", () => {
    const prompt = buildPrompt(useCase, ["Café Rond", "Latte 4,50 $"]);
    expect(prompt).toContain("- store (text)");
    expect(prompt).toContain(
      "- items: a list, one entry per item, each with name (text), price (number)",
    );
    expect(prompt).toContain("1: Café Rond\n2: Latte 4,50 $");
    expect(prompt).not.toContain("previous answer");
  });

  it("includes the previous error on a retry", () => {
    expect(buildPrompt(useCase, ["x"], "date: invalid date")).toContain(
      "Your previous answer was rejected for this reason. Fix it and answer again:\ndate: invalid date",
    );
  });

  it("has a version", () => {
    expect(PROMPT_VERSION).toMatch(/\S/);
  });
});

describe("FakeProvider", () => {
  it("returns saved answers in order, records prompts, and fails when it runs out", async () => {
    const fake = new FakeProvider([{ a: 1 }, { a: 2 }]);
    expect((await fake.extract("p1")).data).toEqual({ a: 1 });
    expect(await fake.extract("p2")).toEqual({
      data: { a: 2 },
      model: "fake",
      usage: { inputTokens: 0, outputTokens: 0 },
    });
    expect(fake.prompts).toEqual(["p1", "p2"]);
    await expect(fake.extract("p3")).rejects.toThrow("no saved answer");
  });
});

describe("AnthropicProvider", () => {
  // A stand-in for the SDK client: records the request and returns a canned message.
  function stubClient(message: Partial<Anthropic.Message>) {
    const requests: Anthropic.MessageCreateParams[] = [];
    const client = {
      messages: {
        create: (body: Anthropic.MessageCreateParams) => {
          requests.push(body);
          return Promise.resolve({
            model: "claude-sonnet-5-5",
            stop_reason: "end_turn",
            stop_details: null,
            usage: { input_tokens: 1200, output_tokens: 300 },
            content: [],
            ...message,
          });
        },
      },
    } as unknown as Anthropic;
    return { client, requests };
  }

  const text = (t: string) =>
    [{ type: "text", text: t, citations: null }] as Anthropic.ContentBlock[];

  it("sends the schema as structured output and parses the JSON answer", async () => {
    const { client, requests } = stubClient({ content: text('{"store":null}') });
    const provider = new AnthropicProvider({ client, model: "claude-sonnet-5-5" });
    const response = await provider.extract("prompt", toJsonSchema(citedSchema(useCase)));

    expect(response).toEqual({
      data: { store: null },
      model: "claude-sonnet-5-5",
      usage: { inputTokens: 1200, outputTokens: 300 },
    });
    const request = requests[0];
    expect(request?.model).toBe("claude-sonnet-5-5");
    expect(request?.output_config?.format?.type).toBe("json_schema");
    // Unsupported constraints are moved out of the schema the API sees.
    expect(JSON.stringify(request?.output_config?.format?.schema)).not.toContain('"maxItems"');
  });

  it.each([
    ["a refusal", { stop_reason: "refusal" as const }, "refused"],
    ["a cut-off answer", { stop_reason: "max_tokens" as const }, "cut off"],
    ["text that is not JSON", { content: text("Here is the data:") }, "not valid JSON"],
  ])("throws LlmOutputError with the usage for %s", async (_label, message, expected) => {
    const provider = new AnthropicProvider({ client: stubClient(message).client });
    const error: unknown = await provider.extract("p", { type: "object" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LlmOutputError);
    expect((error as LlmOutputError).message).toContain(expected);
    expect((error as LlmOutputError).usage).toEqual({ inputTokens: 1200, outputTokens: 300 });
  });
});
