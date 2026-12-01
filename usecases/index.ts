import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { z, type UseCase } from "@paperclerk/core";

function isUseCase(value: unknown): value is UseCase {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<UseCase>;
  return (
    typeof candidate.name === "string" &&
    candidate.schema instanceof z.ZodObject &&
    Array.isArray(candidate.rules) &&
    Array.isArray(candidate.fields)
  );
}

/**
 * Every use case exported from a `.ts` file in this folder. Scanning the folder
 * means adding a use case is adding a file, with no code change.
 */
export async function loadUseCases(dir: string = import.meta.dirname): Promise<UseCase[]> {
  const files = (await readdir(dir)).filter(
    (file) => file.endsWith(".ts") && file !== "index.ts" && !file.endsWith(".d.ts"),
  );
  const byName = new Map<string, UseCase>();
  for (const file of files.sort()) {
    const module = (await import(pathToFileURL(join(dir, file)).href)) as Record<string, unknown>;
    for (const value of Object.values(module).filter(isUseCase)) {
      if (byName.has(value.name)) {
        throw new Error(`Two use cases are named "${value.name}" (second one in ${file})`);
      }
      byName.set(value.name, value);
    }
  }
  return [...byName.values()];
}

export async function loadUseCase(name: string, dir?: string): Promise<UseCase> {
  const useCases = await loadUseCases(dir);
  const found = useCases.find((useCase) => useCase.name === name);
  if (!found) {
    const known = useCases.map((useCase) => useCase.name).join(", ");
    throw new Error(`Unknown use case "${name}". Available: ${known}`);
  }
  return found;
}
