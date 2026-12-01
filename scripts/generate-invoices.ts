// Usage: pnpm generate-invoices
// Writes evals/invoice/NNN.pdf, its answer file NNN.expected.json, and a saved
// model answer NNN.pdf.fake.json so `pnpm eval` also runs offline.
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  checkCitation,
  readDocument,
  type Cited,
  type CitedItems,
  type ExtractedFields,
  type Route,
  type ValueKind,
} from "@paperclerk/core";
import { loadUseCase } from "@paperclerk/usecases";
import { generateInvoices, round2, type InvoiceSpec } from "./lib/invoice-data";
import { LABELS, renderInvoicePdf } from "./lib/invoice-pdf";

const OUT_DIR = resolve(import.meta.dirname, "../evals/invoice");

const SEED = 20261201;
const COUNT = 20;
const FIRST_DATE = "2026-08-17";

/** Printed with a total $100 too high: a correct extraction must route to `failed`. */
const WRONG_TOTALS = new Set(["007", "014"]);

/**
 * Deliberate mistakes in the saved (fake) answers, so an offline eval
 * exercises every metric instead of scoring 100%. The PDFs and answer files
 * stay correct; only the "model" is wrong.
 */
const FAKE_MISTAKES: Record<
  string,
  "dateOffByOneDay" | "totalOffByOneDollar" | "citesWrongLine" | "dropsPoNumber"
> = {
  "004": "dateOffByOneDay",
  "009": "totalOffByOneDollar",
  "012": "citesWrongLine",
  "018": "dropsPoNumber",
};

type Plain = string | number | null;

function expectedFields(spec: InvoiceSpec): Record<string, unknown> {
  return {
    invoiceNumber: spec.invoiceNumber,
    invoiceDate: spec.invoiceDate,
    dueDate: spec.dueDate,
    vendorName: spec.vendor.name,
    clientName: spec.client?.name ?? null,
    poNumber: spec.poNumber,
    currency: "CAD",
    lineItems: spec.items,
    subtotal: spec.subtotal,
    gst: spec.gst,
    qst: spec.qst,
    total: spec.total,
  };
}

/** The printed label of each field, so a value is cited on its labelled line first. */
function labelOf(spec: InvoiceSpec, field: string): string | undefined {
  const l = LABELS[spec.lang];
  const labels: Record<string, string> = {
    invoiceNumber: spec.layout === "receipt" ? l.receiptNumber : l.number,
    invoiceDate: l.date,
    dueDate: l.dueDate,
    poNumber: l.po,
    currency: l.total,
    subtotal: l.subtotal,
    gst: l.gst,
    qst: l.qst,
    total: spec.layout === "receipt" ? l.total.toUpperCase() : l.total,
  };
  return labels[field];
}

/**
 * Cites a value the way a careful model would: the first line (preferring
 * `near`) where the citation check passes. Throws when no line holds it,
 * which means the PDF's text came out unreadable.
 */
function cite(
  field: string,
  kind: ValueKind,
  value: Plain,
  lines: readonly string[],
  near: number[],
): Cited {
  if (value === null) return { value, lines: [] };
  const order = [...near, ...lines.map((_, i) => i + 1)].filter((n) => n >= 1 && n <= lines.length);
  for (const n of order) {
    if (checkCitation(field, kind, { value, lines: [n] }, lines) === null)
      return { value, lines: [n] };
  }
  throw new Error(`${field} "${String(value)}" is on no line of the extracted text`);
}

function linesWith(lines: readonly string[], label: string | undefined): number[] {
  if (label === undefined) return [];
  const needle = label.toLowerCase();
  return lines.flatMap((line, i) => (line.toLowerCase().includes(needle) ? [i + 1] : []));
}

async function fakeAnswer(spec: InvoiceSpec, lines: readonly string[]): Promise<ExtractedFields> {
  const useCase = await loadUseCase("invoice");
  const expected = expectedFields(spec);
  const answer: ExtractedFields = {};
  for (const field of useCase.fields) {
    if (field.kind !== "items") {
      const value = expected[field.name] as Plain;
      answer[field.name] = cite(
        field.name,
        field.kind,
        value,
        lines,
        linesWith(lines, labelOf(spec, field.name)),
      );
      continue;
    }
    const items = spec.items.map((item, index) => {
      const path = `${field.name}[${String(index)}]`;
      const description = cite(`${path}.description`, "text", item.description, lines, []);
      const row = description.lines[0] ?? 1;
      // Receipts print the numbers on the line below the description.
      const near = [row, row + 1];
      return Object.fromEntries(
        field.itemFields.map((sub) => [
          sub.name,
          sub.name === "description"
            ? description
            : cite(
                `${path}.${sub.name}`,
                sub.kind,
                item[sub.name as keyof typeof item],
                lines,
                near,
              ),
        ]),
      );
    });
    const cited: CitedItems = { value: items, lines: [] };
    answer[field.name] = cited;
  }
  return answer;
}

function addDay(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function applyMistake(spec: InvoiceSpec, answer: ExtractedFields, lines: readonly string[]): void {
  const mistake = FAKE_MISTAKES[spec.id];
  const scalar = (name: string): Cited => answer[name] as Cited;
  switch (mistake) {
    case undefined:
      return;
    case "dateOffByOneDay":
      scalar("invoiceDate").value = addDay(spec.invoiceDate);
      return;
    case "totalOffByOneDollar":
      scalar("total").value = round2(spec.total + 1);
      return;
    case "citesWrongLine":
      // The value is right; the line it points to is the last one, which never holds it.
      scalar("vendorName").lines = [lines.length];
      return;
    case "dropsPoNumber":
      answer.poNumber = { value: null, lines: [] };
      return;
  }
}

async function main(): Promise<void> {
  await mkdir(OUT_DIR, { recursive: true });
  const specs = generateInvoices({
    count: COUNT,
    seed: SEED,
    firstDate: FIRST_DATE,
    wrongTotals: WRONG_TOTALS,
    needPoNumber: new Set(
      Object.entries(FAKE_MISTAKES).flatMap(([id, m]) => (m === "dropsPoNumber" ? [id] : [])),
    ),
  });

  for (const spec of specs) {
    const pdf = await renderInvoicePdf(spec);
    const filename = `${spec.id}.pdf`;
    const lines = await readDocument(pdf, filename);
    const answer = await fakeAnswer(spec, lines);
    applyMistake(spec, answer, lines);

    const expectedRoute: Route = spec.wrongTotal ? "failed" : "auto_approved";
    const expected = { expectedRoute, fields: expectedFields(spec) };

    await writeFile(join(OUT_DIR, filename), pdf);
    await writeFile(
      join(OUT_DIR, `${spec.id}.expected.json`),
      `${JSON.stringify(expected, null, 2)}\n`,
    );
    await writeFile(join(OUT_DIR, `${filename}.fake.json`), `${JSON.stringify(answer, null, 2)}\n`);
    console.log(
      `${filename}  ${spec.layout.padEnd(9)} ${spec.lang}  ${String(spec.items.length)} items  ${String(lines.length)} lines` +
        (spec.wrongTotal ? "  wrong total" : "") +
        (FAKE_MISTAKES[spec.id] ? `  fake answer: ${FAKE_MISTAKES[spec.id] ?? ""}` : ""),
    );
  }
  console.log(`\n${String(specs.length)} invoices written to evals/invoice/`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
