import { PrismaPg } from "@prisma/adapter-pg";
import type { EvalRun } from "@paperclerk/core";
import { PrismaClient } from "../generated/prisma/client.ts";
import { toJson } from "../prisma/json";

/**
 * Saves a `pnpm eval` run to `eval_runs`. Exported for the eval script so the
 * database stays owned by the API package.
 */
export async function saveEvalRun(databaseUrl: string, run: EvalRun): Promise<void> {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  try {
    await prisma.evalRun.create({
      data: {
        useCase: run.useCase,
        model: run.model,
        promptVersion: run.promptVersion,
        fieldResults: toJson(run.documents),
        summary: toJson(run.summary),
        createdAt: new Date(run.createdAt),
      },
    });
  } finally {
    await prisma.$disconnect();
  }
}
