export type JsonSchema = Record<string, unknown>;

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface LlmResponse {
  /** Parsed JSON as the model returned it: not validated yet. */
  data: unknown;
  /** The model that actually answered. */
  model: string;
  usage: TokenUsage;
}

/**
 * The model answered but its output can't be used (refusal, cut off, not JSON).
 * Extraction treats it like a schema failure and retries; the tokens still count.
 */
export class LlmOutputError extends Error {
  constructor(
    message: string,
    readonly model: string,
    readonly usage: TokenUsage,
  ) {
    super(message);
    this.name = "LlmOutputError";
  }
}

export interface LlmProvider {
  /** Asks for JSON matching `jsonSchema`. Throws `LlmOutputError` for unusable output. */
  extract(prompt: string, jsonSchema: JsonSchema): Promise<LlmResponse>;
}
