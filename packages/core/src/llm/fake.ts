import type { LlmProvider, LlmResponse } from "./provider";

export const FAKE_MODEL = "fake";

/**
 * Returns saved answers in order, one per call, so tests and offline demos
 * need no API key. Pass two answers to exercise the retry.
 */
export class FakeProvider implements LlmProvider {
  private readonly answers: unknown[];
  readonly prompts: string[] = [];

  constructor(answers: readonly unknown[]) {
    this.answers = [...answers];
  }

  extract(prompt: string): Promise<LlmResponse> {
    this.prompts.push(prompt);
    if (this.answers.length === 0) {
      return Promise.reject(new Error("FakeProvider has no saved answer left"));
    }
    return Promise.resolve({
      data: this.answers.shift(),
      model: FAKE_MODEL,
      usage: { inputTokens: 0, outputTokens: 0 },
    });
  }
}
