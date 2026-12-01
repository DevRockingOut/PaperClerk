import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { Inject, Injectable } from "@nestjs/common";
import { AnthropicProvider, FakeProvider, type LlmProvider } from "@paperclerk/core";
import { AppConfig } from "../config";

/**
 * Claude when ANTHROPIC_API_KEY is set. Otherwise FakeProvider with the answer
 * saved as `<fakeAnswersDir>/<filename>.fake.json`, so the API runs offline.
 */
@Injectable()
export class ProviderFactory {
  constructor(@Inject(AppConfig) private readonly config: AppConfig) {}

  async forDocument(filename: string): Promise<LlmProvider> {
    if (this.config.anthropicApiKey) {
      return new AnthropicProvider({
        apiKey: this.config.anthropicApiKey,
        model: this.config.anthropicModel,
      });
    }
    // basename: the uploaded name must not reach outside the answers folder.
    const answerFile = join(this.config.fakeAnswersDir, `${basename(filename)}.fake.json`);
    if (!existsSync(answerFile)) {
      throw new Error(`No ANTHROPIC_API_KEY and no saved answer for "${basename(filename)}"`);
    }
    return new FakeProvider([JSON.parse(await readFile(answerFile, "utf8")) as unknown]);
  }
}
