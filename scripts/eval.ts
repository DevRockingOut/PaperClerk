// Usage: pnpm eval --usecase <name> [--model <id>] [--verbose]
// Runs the extraction pipeline on every labelled document in evals/, prints
// the scores, and saves the run to evals/results/ and to the eval_runs table.
// Uses Claude when ANTHROPIC_API_KEY is set, otherwise the saved answers
// (<file>.fake.json) with model "fake".
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { parseArgs, styleText } from "node:util";
import {
  AnthropicProvider,
  AUTO_APPROVE_PRECISION_TARGET,
  FAKE_MODEL,
  pricingSchema,
  PROMPT_VERSION,
  summarize,
  type DocumentResult,
  type EvalRun,
  type FieldResult,
  type LlmProvider,
  type Ratio,
} from "@paperclerk/core";
import { loadUseCase } from "@paperclerk/usecases";
import { fakeProviderFor, loadEvalCases, runEval, type EvalCase } from "./lib/eval";

const ROOT = resolve(import.meta.dirname, "..");
const EVALS_DIR = join(ROOT, "evals");
const RESULTS_DIR = join(EVALS_DIR, "results");

/** Fields below this accuracy are highlighted. */
const WEAK_FIELD = 0.9;

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      usecase: { type: "string" },
      model: { type: "string" },
      verbose: { type: "boolean", default: false },
    },
  });
  if (values.usecase === undefined) {
    throw new Error("Usage: pnpm eval --usecase <name> [--model <id>] [--verbose]");
  }

  const envFile = join(ROOT, ".env");
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const pricing = pricingSchema.parse(
    JSON.parse(await readFile(join(ROOT, "config/pricing.json"), "utf8")),
  );
  const useCase = await loadUseCase(values.usecase);
  const cases = await loadEvalCases(useCase, EVALS_DIR);
  if (cases.length === 0) throw new Error(`No labelled documents in evals/${useCase.name}/`);

  const { model, providerFor } = pickProvider(values.model);
  const real = cases.filter((c) => c.source === "real").length;
  console.log(`\n  PaperClerk eval · ${useCase.name} · ${model} · prompt ${PROMPT_VERSION}`);
  console.log(
    `  ${String(cases.length)} documents (${String(cases.length - real)} synthetic + ${String(real)} real)\n`,
  );

  const documents = await runEval({
    useCase,
    cases,
    providerFor,
    pricing,
    onProgress: (done, total) => {
      if (process.stdout.isTTY) process.stdout.write(`\r  ${String(done)}/${String(total)}`);
    },
  });
  if (process.stdout.isTTY) process.stdout.write("\r          \r");

  const run: EvalRun = {
    useCase: useCase.name,
    model,
    promptVersion: PROMPT_VERSION,
    createdAt: new Date().toISOString(),
    documents,
    summary: summarize(
      useCase.fields.map((f) => f.name),
      documents,
    ),
  };
  printReport(run);
  if (values.verbose) printFailures(documents);
  await save(run);
}

function pickProvider(requestedModel: string | undefined): {
  model: string;
  providerFor: (evalCase: EvalCase) => Promise<LlmProvider>;
} {
  if (process.env.ANTHROPIC_API_KEY) {
    const provider = new AnthropicProvider({
      model: requestedModel ?? (process.env.ANTHROPIC_MODEL || undefined),
    });
    return { model: provider.model, providerFor: () => Promise.resolve(provider) };
  }
  if (requestedModel !== undefined) {
    throw new Error(`--model ${requestedModel} needs ANTHROPIC_API_KEY in .env`);
  }
  return { model: FAKE_MODEL, providerFor: fakeProviderFor };
}

const percent = (rate: number | null): string =>
  rate === null ? "n/a" : `${String(Math.round(rate * 100))}%`;
const fraction = (r: Ratio): string => `(${String(r.count)}/${String(r.total)})`;
const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)}s`;

function printReport({ summary }: EvalRun): void {
  const names = Object.keys(summary.fieldAccuracy);
  const width = Math.max(14, ...names.map((n) => n.length + 2));
  console.log(`  ${"field".padEnd(width)}accuracy`);
  for (const [name, ratio] of Object.entries(summary.fieldAccuracy)) {
    const value = percent(ratio.rate).padStart(8);
    const weak = ratio.rate !== null && ratio.rate < WEAK_FIELD;
    console.log(`  ${name.padEnd(width)}${weak ? styleText("yellow", value) : value}`);
  }

  const row = (label: string, ratio: Ratio, withFraction = true): string =>
    `  ${label.padEnd(24)}${percent(ratio.rate).padStart(6)}` +
    (withFraction ? `   ${fraction(ratio)}` : "");
  const precision = summary.autoApprovePrecision;
  const belowTarget = precision.rate !== null && precision.rate < AUTO_APPROVE_PRECISION_TARGET;
  const precisionRow = `${row("auto-approve precision", precision)}   target ≥ ${percent(AUTO_APPROVE_PRECISION_TARGET)}`;

  console.log("");
  console.log(row("overall field accuracy", summary.overallAccuracy, false));
  console.log(row("all fields correct", summary.allFieldsCorrect));
  console.log(row("expected route matched", summary.routeMatched));
  console.log(row("auto-approved", summary.autoApproved));
  console.log(belowTarget ? styleText("red", precisionRow) : precisionRow);
  console.log("");
  console.log(
    `  cost   $${summary.costPerDocumentUsd.toFixed(3)}/doc  ·  $${summary.totalCostUsd.toFixed(2)} total`,
  );
  console.log(`  time   p50 ${seconds(summary.p50Ms)}  ·  p95 ${seconds(summary.p95Ms)}`);
}

const show = (value: unknown): string => (value === undefined ? "null" : JSON.stringify(value));

/** What differs in a field, keeping line-item lists short: only the first differing item. */
function describeMismatch(name: string, field: FieldResult): string {
  const { expected, actual } = field;
  if (Array.isArray(expected) && Array.isArray(actual)) {
    if (expected.length !== actual.length) {
      return `${name}: expected ${String(expected.length)} items, got ${String(actual.length)}`;
    }
    const index = expected.findIndex((item, i) => show(item) !== show(actual[i]));
    return `${name}[${String(index)}]: expected ${show(expected[index])}, got ${show(actual[index])}`;
  }
  return `${name}: expected ${show(expected)}, got ${show(actual)}`;
}

function printFailures(documents: readonly DocumentResult[]): void {
  const failing = documents.filter(
    (d) =>
      Object.values(d.fields).some((f) => !f.correct) ||
      (d.expectedRoute !== null && d.route !== d.expectedRoute),
  );
  console.log(`\n  Failing documents (${String(failing.length)})`);
  for (const doc of failing) {
    const route =
      doc.expectedRoute !== null && doc.route !== doc.expectedRoute
        ? `${doc.route} (expected ${doc.expectedRoute})`
        : doc.route;
    console.log(`  ${doc.document}  ${route}  confidence ${doc.confidence.toFixed(2)}`);
    for (const [name, field] of Object.entries(doc.fields)) {
      if (!field.correct) console.log(`    ${describeMismatch(name, field)}`);
    }
  }
}

async function save(run: EvalRun): Promise<void> {
  await mkdir(RESULTS_DIR, { recursive: true });
  // 2026-12-01T00:15:42.123Z → 2026-12-01T00-15 (colons aren't allowed in Windows filenames).
  const stamp = run.createdAt.slice(0, 16).replace(":", "-");
  const file = join(RESULTS_DIR, `${stamp}_${run.useCase}_${run.model}.json`);
  await writeFile(file, `${JSON.stringify(run, null, 2)}\n`);
  console.log(`\n  Saved → ${relative(ROOT, file).replaceAll("\\", "/")}`);

  // The JSON file is enough to compare runs, so a missing database only warns.
  const databaseUrl = process.env.DATABASE_URL;
  try {
    if (!databaseUrl) throw new Error("DATABASE_URL is not set");
    const { saveEvalRun } = await import("@paperclerk/api/save-eval-run");
    await saveEvalRun(databaseUrl, run);
    console.log("  Saved → eval_runs table\n");
  } catch (error) {
    const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
    console.warn(styleText("yellow", `  Not saved to eval_runs: ${reason ?? "unknown error"}\n`));
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
