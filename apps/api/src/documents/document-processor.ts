import { Inject, Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common";
import { extract, type Pricing } from "@paperclerk/core";
import { Prisma } from "../generated/prisma/client.ts";
import { toJson } from "../prisma/json";
import { PrismaService } from "../prisma/prisma.service";
import { UseCasesService } from "../use-cases/use-cases.service";
import { PRICING } from "./pricing";
import { ProviderFactory } from "./provider-factory";

/**
 * Runs extraction in the background after upload, in this process. The
 * document's status is the only tracking; a real job queue comes later.
 */
@Injectable()
export class DocumentProcessor implements OnApplicationBootstrap {
  private readonly logger = new Logger(DocumentProcessor.name);
  private readonly running = new Set<Promise<void>>();

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UseCasesService) private readonly useCases: UseCasesService,
    @Inject(ProviderFactory) private readonly providers: ProviderFactory,
    @Inject(PRICING) private readonly pricing: Pricing,
  ) {}

  /** A restart loses in-flight work; the file is stored, so pick it up again. */
  async onApplicationBootstrap(): Promise<void> {
    const stuck = await this.prisma.document.findMany({
      where: { status: "processing" },
      select: { id: true },
    });
    for (const { id } of stuck) this.enqueue(id);
  }

  enqueue(documentId: string): void {
    const job = this.process(documentId).finally(() => this.running.delete(job));
    this.running.add(job);
  }

  /** Resolves once every queued document is done. Lets tests wait without polling. */
  async idle(): Promise<void> {
    while (this.running.size > 0) await Promise.all(this.running);
  }

  private async process(documentId: string): Promise<void> {
    try {
      const document = await this.prisma.document.findUniqueOrThrow({ where: { id: documentId } });
      const useCase = this.useCases.find(document.useCase);
      if (!useCase) throw new Error(`Use case "${document.useCase}" no longer exists`);
      const provider = await this.providers.forDocument(document.filename);
      const x = await extract({ useCase, lines: document.lines, provider, pricing: this.pricing });

      await this.prisma.$transaction([
        this.prisma.extraction.create({
          data: {
            documentId,
            fields: x.fields ? toJson(x.fields) : Prisma.DbNull,
            checks: toJson(x.checks),
            citationIssues: toJson(x.citationIssues),
            confidence: x.confidence,
            route: x.route,
            model: x.model,
            promptVersion: x.promptVersion,
            inputTokens: x.usage.inputTokens,
            outputTokens: x.usage.outputTokens,
            costUsd: x.usage.costUsd,
            latencyMs: x.latencyMs,
            attempts: x.attempts,
            error: x.error,
          },
        }),
        this.prisma.document.update({
          where: { id: documentId },
          data: { status: x.route, confidence: x.confidence, error: null },
        }),
      ]);
    } catch (error) {
      // Provider down, bad key, no saved answer: the document goes to the red queue.
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Processing ${documentId} failed: ${message}`);
      await this.prisma.document
        .update({ where: { id: documentId }, data: { status: "failed", error: message } })
        .catch((updateError: unknown) => {
          this.logger.error(updateError);
        });
    }
  }
}
