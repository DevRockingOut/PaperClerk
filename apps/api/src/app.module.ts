import { Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { AppConfig, loadConfig } from "./config";
import { DocumentProcessor } from "./documents/document-processor";
import { DocumentsController } from "./documents/documents.controller";
import { DocumentsService } from "./documents/documents.service";
import { pricingProvider } from "./documents/pricing";
import { ProviderFactory } from "./documents/provider-factory";
import { ErrorFilter } from "./errors";
import { EvalsController } from "./evals/evals.controller";
import { ExportController } from "./export/export.controller";
import { PrismaService } from "./prisma/prisma.service";
import { ReviewsController } from "./reviews/reviews.controller";
import { ReviewsService } from "./reviews/reviews.service";
import { UseCasesController } from "./use-cases/use-cases.controller";
import { UseCasesService } from "./use-cases/use-cases.service";

// One module: the API is a thin layer, so feature modules would only add wiring.
@Module({
  controllers: [
    DocumentsController,
    ReviewsController,
    UseCasesController,
    EvalsController,
    ExportController,
  ],
  providers: [
    { provide: AppConfig, useFactory: loadConfig },
    { provide: APP_FILTER, useClass: ErrorFilter },
    pricingProvider,
    PrismaService,
    UseCasesService,
    ProviderFactory,
    DocumentProcessor,
    DocumentsService,
    ReviewsService,
  ],
})
export class AppModule {}
