import { Controller, Get, Inject, Query } from "@nestjs/common";
import { evalSummarySchema, z, type DocumentResult, type EvalSummary } from "@paperclerk/core";
import { parseInput } from "../errors";
import { evalDocumentsSchema } from "../prisma/json";
import { PrismaService } from "../prisma/prisma.service";

const evalsQuery = z.object({ useCase: z.string().min(1).optional() });

export interface EvalRunDto {
  id: string;
  useCase: string;
  model: string;
  promptVersion: string;
  /** Per document: each field's expected and extracted value, and the route taken. */
  fieldResults: DocumentResult[];
  summary: EvalSummary;
  createdAt: Date;
}

@Controller("evals")
export class EvalsController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Saved eval runs, newest first. Runs are written by `pnpm eval`. */
  @Get()
  async list(@Query() query: unknown): Promise<EvalRunDto[]> {
    const { useCase } = parseInput(evalsQuery, query);
    const runs = await this.prisma.evalRun.findMany({
      where: useCase ? { useCase } : {},
      orderBy: { createdAt: "desc" },
    });
    return runs.map((run) => ({
      id: run.id,
      useCase: run.useCase,
      model: run.model,
      promptVersion: run.promptVersion,
      fieldResults: evalDocumentsSchema.parse(run.fieldResults),
      summary: evalSummarySchema.parse(run.summary),
      createdAt: run.createdAt,
    }));
  }
}
