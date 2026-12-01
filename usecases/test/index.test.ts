import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadUseCase, loadUseCases } from "../index";

describe("loadUseCases", () => {
  it("finds every use case in the folder", async () => {
    const names = (await loadUseCases()).map((useCase) => useCase.name).sort();
    expect(names).toEqual(["invoice", "purchase-order"]);
  });

  it("loads one by name and lists the known names for an unknown one", async () => {
    expect((await loadUseCase("invoice")).name).toBe("invoice");
    await expect(loadUseCase("receipt")).rejects.toThrow(
      'Unknown use case "receipt". Available: invoice, purchase-order',
    );
  });

  it("rejects two use cases with the same name", async () => {
    const dir = await mkdtemp(join(tmpdir(), "usecases-"));
    try {
      const reexport = `export { invoice } from ${JSON.stringify(join(import.meta.dirname, "..", "invoice.ts"))};\n`;
      await writeFile(join(dir, "a.ts"), reexport);
      await writeFile(join(dir, "b.ts"), reexport);
      await expect(loadUseCases(dir)).rejects.toThrow('Two use cases are named "invoice"');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
