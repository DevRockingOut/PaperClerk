import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { extname, join, relative } from "node:path";
import {
  evaluateDocument,
  FakeProvider,
  parseExpected,
  readDocument,
  SUPPORTED_EXTENSIONS,
  type DocumentResult,
  type ExpectedAnswer,
  type LlmProvider,
  type Pricing,
  type UseCase,
} from "@paperclerk/core";

export interface EvalCase {
  /** Relative to `evals/`, e.g. "invoice/003.pdf". */
  document: string;
  path: string;
  source: "synthetic" | "real";
  lines: string[];
  expected: ExpectedAnswer;
}

const isDocument = (file: string): boolean =>
  (SUPPORTED_EXTENSIONS as readonly string[]).includes(extname(file).toLowerCase());

async function loadFolder(
  useCase: UseCase,
  evalsDir: string,
  dir: string,
  source: EvalCase["source"],
): Promise<EvalCase[]> {
  if (!existsSync(dir)) return [];
  const files = (await readdir(dir)).filter(isDocument).sort();
  return Promise.all(
    files.map(async (file): Promise<EvalCase> => {
      const path = join(dir, file);
      const answerFile = join(dir, `${file.slice(0, -extname(file).length)}.expected.json`);
      if (!existsSync(answerFile)) throw new Error(`${path} has no answer file (${answerFile})`);
      const document = relative(evalsDir, path).replaceAll("\\", "/");
      try {
        const expected = parseExpected(
          useCase,
          JSON.parse(await readFile(answerFile, "utf8")) as unknown,
        );
        const lines = await readDocument(await readFile(path), file);
        return { document, path, source, lines, expected };
      } catch (error) {
        throw new Error(`${document}: ${error instanceof Error ? error.message : String(error)}`, {
          cause: error,
        });
      }
    }),
  );
}

/**
 * Every labelled document for a use case: synthetic ones in `evals/<use case>/`,
 * real ones in `evals/real/<use case>/`. Each needs a `<name>.expected.json`.
 */
export async function loadEvalCases(useCase: UseCase, evalsDir: string): Promise<EvalCase[]> {
  return [
    ...(await loadFolder(useCase, evalsDir, join(evalsDir, useCase.name), "synthetic")),
    ...(await loadFolder(useCase, evalsDir, join(evalsDir, "real", useCase.name), "real")),
  ];
}

/** The saved model answer next to the document (`<file>.fake.json`). */
export async function fakeProviderFor(evalCase: EvalCase): Promise<FakeProvider> {
  const answerFile = `${evalCase.path}.fake.json`;
  if (!existsSync(answerFile)) {
    throw new Error(`No ANTHROPIC_API_KEY and no saved answer at ${answerFile}`);
  }
  return new FakeProvider([JSON.parse(await readFile(answerFile, "utf8")) as unknown]);
}

export interface RunEvalInput {
  useCase: UseCase;
  cases: readonly EvalCase[];
  providerFor: (evalCase: EvalCase) => Promise<LlmProvider>;
  pricing: Pricing;
  onProgress?: (done: number, total: number) => void;
}

/** One document at a time, so latencies aren't skewed by parallel calls. */
export async function runEval(input: RunEvalInput): Promise<DocumentResult[]> {
  const results: DocumentResult[] = [];
  for (const evalCase of input.cases) {
    results.push(
      await evaluateDocument({
        useCase: input.useCase,
        document: evalCase.document,
        lines: evalCase.lines,
        expected: evalCase.expected,
        provider: await input.providerFor(evalCase),
        pricing: input.pricing,
      }),
    );
    input.onProgress?.(results.length, input.cases.length);
  }
  return results;
}
