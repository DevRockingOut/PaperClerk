// Usage: pnpm extract <file> --usecase <name>
// Uses Claude when ANTHROPIC_API_KEY is set, otherwise FakeProvider with the
// saved answer next to the file (<file>.fake.json).
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  AnthropicProvider,
  extract,
  FakeProvider,
  pricingSchema,
  readDocument,
  type Cited,
  type CitedItems,
  type Extraction,
  type LlmProvider,
} from "@paperclerk/core";
import { loadUseCase } from "@paperclerk/usecases";

const ROOT = resolve(import.meta.dirname, "..");

async function main(): Promise<void> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { usecase: { type: "string" } },
  });
  const [file] = positionals;
  if (file === undefined || values.usecase === undefined) {
    throw new Error("Usage: pnpm extract <file> --usecase <name>");
  }
  // pnpm runs root scripts from the repo root; INIT_CWD is where the user typed the command.
  const path = resolve(process.env.INIT_CWD ?? process.cwd(), file);

  const envFile = resolve(ROOT, ".env");
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const pricing = pricingSchema.parse(
    JSON.parse(await readFile(resolve(ROOT, "config/pricing.json"), "utf8")),
  );
  const useCase = await loadUseCase(values.usecase);
  const lines = await readDocument(await readFile(path), basename(path));
  const provider = await pickProvider(path);

  const extraction = await extract({ useCase, lines, provider, pricing });
  print(lines, extraction);
}

async function pickProvider(path: string): Promise<LlmProvider> {
  if (process.env.ANTHROPIC_API_KEY) {
    return new AnthropicProvider({ model: process.env.ANTHROPIC_MODEL || undefined });
  }
  const answerFile = `${path}.fake.json`;
  if (!existsSync(answerFile)) {
    throw new Error(`No ANTHROPIC_API_KEY and no saved answer at ${answerFile}`);
  }
  console.log(`No ANTHROPIC_API_KEY: using FakeProvider with ${basename(answerFile)}\n`);
  return new FakeProvider([JSON.parse(await readFile(answerFile, "utf8")) as unknown]);
}

function citedText({ value, lines }: Cited): string {
  const shown = value === null ? "null" : JSON.stringify(value);
  return lines.length > 0 ? `${shown}  [line ${lines.join(", ")}]` : shown;
}

function print(lines: readonly string[], x: Extraction): void {
  console.log(`Document: ${String(lines.length)} lines\n`);

  console.log("Fields");
  if (x.fields === null) {
    console.log(`  (none: the output never matched the schema)\n  ${x.error ?? ""}`);
  } else {
    for (const [name, field] of Object.entries(x.fields)) {
      if (!Array.isArray(field.value)) {
        console.log(`  ${name}: ${citedText(field as Cited)}`);
        continue;
      }
      console.log(`  ${name}:`);
      (field as CitedItems).value.forEach((item, index) => {
        console.log(`    #${String(index + 1)}`);
        for (const [sub, cited] of Object.entries(item)) {
          console.log(`      ${sub}: ${citedText(cited)}`);
        }
      });
    }
  }

  console.log("\nChecks");
  for (const check of x.checks) {
    const mark = check.pass ? "pass" : check.severity === "error" ? "FAIL" : "warn";
    console.log(`  ${mark}  ${check.id}: ${check.detail}`);
  }

  console.log("\nCitations");
  if (x.citationIssues.length === 0) console.log("  all citations match");
  for (const issue of x.citationIssues) {
    console.log(`  ${issue.problem}  ${issue.detail}`);
  }

  console.log(`\nConfidence: ${x.confidence.toFixed(2)}  Route: ${x.route}`);
  console.log(
    `Model: ${x.model}  Prompt: ${x.promptVersion}  Attempts: ${String(x.attempts)}  ` +
      `Tokens: ${String(x.usage.inputTokens)} in / ${String(x.usage.outputTokens)} out  ` +
      `Cost: $${x.usage.costUsd.toFixed(4)}  Latency: ${String(x.latencyMs)} ms`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
