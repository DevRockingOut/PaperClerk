import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "@paperclerk/core";

/** Repository root: `.env`, `config/` and `samples/` live there. */
export const ROOT = resolve(import.meta.dirname, "../../..");

// `KEY=` in .env means "not set", not an empty string.
const optional = z
  .string()
  .optional()
  .transform((value) => value || undefined);

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().positive().default(3000),
  ANTHROPIC_API_KEY: optional,
  ANTHROPIC_MODEL: optional,
  FAKE_ANSWERS_DIR: z.string().default(join(ROOT, "samples")),
});

export class AppConfig {
  constructor(
    readonly databaseUrl: string,
    readonly port: number,
    /** Unset → FakeProvider with saved answers from `fakeAnswersDir`. */
    readonly anthropicApiKey: string | undefined,
    readonly anthropicModel: string | undefined,
    readonly fakeAnswersDir: string,
  ) {}
}

export function loadConfig(): AppConfig {
  const envFile = join(ROOT, ".env");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
  const env = parsed.data;
  return new AppConfig(
    env.DATABASE_URL,
    env.PORT,
    env.ANTHROPIC_API_KEY,
    env.ANTHROPIC_MODEL,
    env.FAKE_ANSWERS_DIR,
  );
}
