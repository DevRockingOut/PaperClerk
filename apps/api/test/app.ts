import { join } from "node:path";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { AppModule } from "../src/app.module";
import { AppConfig } from "../src/config";
import { DocumentProcessor } from "../src/documents/document-processor";
import { PrismaService } from "../src/prisma/prisma.service";
import { TEST_DATABASE_URL } from "./test-db";

export const FIXTURES = join(import.meta.dirname, "fixtures");

export interface TestApp {
  app: INestApplication;
  prisma: PrismaService;
  /** Waits until background processing is done. */
  idle(): Promise<void>;
}

/** The real app on the test database, with no API key: FakeProvider reads answers from `fixtures/`. */
export async function createTestApp(): Promise<TestApp> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AppConfig)
    .useValue(new AppConfig(TEST_DATABASE_URL, 0, undefined, undefined, FIXTURES))
    .compile();
  const app = moduleRef.createNestApplication();
  app.useLogger(false);
  await app.init();
  const processor = app.get(DocumentProcessor);
  return { app, prisma: app.get(PrismaService), idle: () => processor.idle() };
}

export async function resetDatabase(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe(
    "TRUNCATE documents, extractions, reviews, eval_runs RESTART IDENTITY CASCADE",
  );
}
