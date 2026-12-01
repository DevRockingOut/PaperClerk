import Anthropic from "@anthropic-ai/sdk";
import { transformJSONSchema } from "@anthropic-ai/sdk/lib/transform-json-schema";
import { LlmOutputError, type JsonSchema, type LlmProvider, type LlmResponse } from "./provider";

export const DEFAULT_MODEL = "claude-sonnet-5-5";

// Invoices with many line items produce long JSON; hitting the cap would cut it off.
const MAX_TOKENS = 16000;

export interface AnthropicProviderOptions {
  model?: string;
  /** Defaults to the SDK's own lookup (ANTHROPIC_API_KEY, then other credentials). */
  apiKey?: string;
  /** Injected in tests so they never reach the real API. */
  client?: Anthropic;
}

/** Structured outputs: the API constrains the reply to the JSON Schema. */
export class AnthropicProvider implements LlmProvider {
  readonly model: string;
  private readonly client: Anthropic;

  constructor(options: AnthropicProviderOptions = {}) {
    this.model = options.model ?? DEFAULT_MODEL;
    this.client = options.client ?? new Anthropic({ apiKey: options.apiKey });
  }

  async extract(prompt: string, jsonSchema: JsonSchema): Promise<LlmResponse> {
    const response = await this.client.messages.create({
      model: this.model,
      max_tokens: MAX_TOKENS,
      messages: [{ role: "user", content: prompt }],
      output_config: {
        // Moves constraints the API doesn't support (maxItems, patterns...) into
        // descriptions; Zod still enforces them on the way back.
        format: { type: "json_schema", schema: transformJSONSchema(jsonSchema) },
      },
    });

    const usage = {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    };
    const fail = (message: string) => new LlmOutputError(message, response.model, usage);

    if (response.stop_reason === "refusal") {
      throw fail(`The model refused: ${response.stop_details?.explanation ?? "no explanation"}`);
    }
    if (response.stop_reason === "max_tokens") {
      throw fail(`The answer was cut off at ${String(MAX_TOKENS)} output tokens`);
    }

    const text = response.content
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("");
    try {
      return { data: JSON.parse(text) as unknown, model: response.model, usage };
    } catch {
      throw fail("The answer was not valid JSON");
    }
  }
}
