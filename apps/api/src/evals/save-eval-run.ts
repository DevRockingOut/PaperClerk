import { PrismaPg } from "@prisma/adapter-pg";
import type { EvalRun } from "@paperclerk/core";
import { PrismaClient } from "../generated/prisma/client.ts";
import { toJson } from "../prisma/json";

// Exported for the scripts so the database stays owned by the API package.

/** Saves a `pnpm eval` run to `eval_runs`. */
export async function saveEvalRun(databaseUrl: string, run: EvalRun): Promise<void> {
  await withPrisma(databaseUrl, async (prisma) => {
    await prisma.evalRun.create({ data: evalRunRow(run) });
  });
}

/**
 * Loads saved runs into `eval_runs` only when the table is empty, so running it
 * on every start never duplicates them. Returns how many runs were added.
 */
export async function importEvalRuns(
  databaseUrl: string,
  runs: readonly EvalRun[],
): Promise<number> {
  return withPrisma(databaseUrl, async (prisma) => {
    if ((await prisma.evalRun.count()) > 0) return 0;
    await prisma.evalRun.createMany({ data: runs.map(evalRunRow) });
    return runs.length;
  });
}

function evalRunRow(run: EvalRun) {
  return {
    useCase: run.useCase,
    model: run.model,
    promptVersion: run.promptVersion,
    fieldResults: toJson(run.documents),
    summary: toJson(run.summary),
    createdAt: new Date(run.createdAt),
  };
}

async function withPrisma<T>(
  databaseUrl: string,
  work: (prisma: PrismaClient) => Promise<T>,
): Promise<T> {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  try {
    return await work(prisma);
  } finally {
    await prisma.$disconnect();
  }
}
