// Usage: pnpm seed-evals
// Loads the runs saved in evals/results/ into the eval_runs table when it is
// empty, so a fresh database (e.g. `docker compose up`) has a Quality page.
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { evalRunSchema, z, type EvalRun } from "@paperclerk/core";
import { importEvalRuns } from "@paperclerk/api/save-eval-run";

const ROOT = resolve(import.meta.dirname, "..");
const RESULTS_DIR = join(ROOT, "evals", "results");

async function main(): Promise<void> {
  const envFile = join(ROOT, ".env");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is not set");

  const runs = await loadSavedRuns();
  if (runs.length === 0) {
    console.log("No saved eval runs in evals/results/");
    return;
  }
  const added = await importEvalRuns(databaseUrl, runs);
  console.log(
    added === 0
      ? "eval_runs already has runs; nothing imported"
      : `Imported ${String(added)} eval runs from evals/results/`,
  );
}

async function loadSavedRuns(): Promise<EvalRun[]> {
  if (!existsSync(RESULTS_DIR)) return [];
  const files = (await readdir(RESULTS_DIR)).filter((f) => f.endsWith(".json")).sort();
  return Promise.all(
    files.map(async (file) => {
      const parsed = evalRunSchema.safeParse(
        JSON.parse(await readFile(join(RESULTS_DIR, file), "utf8")),
      );
      if (!parsed.success) {
        throw new Error(
          `evals/results/${file} is not a saved run:\n${z.prettifyError(parsed.error)}`,
        );
      }
      return parsed.data;
    }),
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
