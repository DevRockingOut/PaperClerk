import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { AppConfig } from "./config";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  const config = app.get(AppConfig);
  await app.listen(config.port);
  const provider = config.anthropicApiKey ? "Anthropic" : "FakeProvider (no ANTHROPIC_API_KEY)";
  console.log(`PaperClerk API on http://localhost:${String(config.port)} using ${provider}`);
}

void bootstrap();
