import type { Server } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { summarize, type EvalRun } from "@paperclerk/core";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { DocumentDetailDto, DocumentDto } from "../src/documents/document.dto";
import type { ErrorBody } from "../src/errors";
import { importEvalRuns } from "../src/evals/save-eval-run";
import { createTestApp, FIXTURES, resetDatabase, type TestApp } from "./app";
import { TEST_DATABASE_URL } from "./test-db";

let t: TestApp;
const http = () => request(t.app.getHttpServer() as Server);

async function upload(filename: string, useCase = "invoice") {
  const bytes = await readFile(join(FIXTURES, filename));
  return http().post("/documents").field("useCase", useCase).attach("file", bytes, filename);
}

/** Uploads a fixture and waits for its background processing. */
async function uploadAndProcess(filename: string): Promise<DocumentDetailDto> {
  const created = await upload(filename);
  expect(created.status).toBe(201);
  await t.idle();
  const id = (created.body as DocumentDto).id;
  return (await http().get(`/documents/${id}`).expect(200)).body as DocumentDetailDto;
}

function errorCode(response: request.Response): string {
  return (response.body as ErrorBody).error.code;
}

beforeAll(async () => {
  // The fixtures' invoice dates are checked against "today"; only Date is faked, and it
  // keeps ticking so createdAt (set by Prisma, not Postgres) still orders documents.
  vi.useFakeTimers({
    toFake: ["Date"],
    now: new Date("2026-11-30T12:00:00Z"),
    shouldAdvanceTime: true,
  });
  t = await createTestApp();
});

beforeEach(async () => {
  await t.idle();
  await resetDatabase(t.prisma);
});

afterAll(async () => {
  await t.idle();
  await t.app.close();
  vi.useRealTimers();
});

describe("POST /documents", () => {
  it("returns the new document as processing, then processes it in the background", async () => {
    const created = await upload("invoice-old.txt");
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      filename: "invoice-old.txt",
      mimeType: "text/plain",
      useCase: "invoice",
      status: "processing",
      confidence: null,
    });

    await t.idle();
    const { id } = created.body as DocumentDto;
    const detail = (await http().get(`/documents/${id}`).expect(200)).body as DocumentDetailDto;
    expect(detail.document).toMatchObject({ status: "needs_review", confidence: 0.8 });
    expect(detail.lines[0]).toBe("Bureautique Laval inc.");
    expect(detail.extraction).toMatchObject({
      route: "needs_review",
      model: "fake",
      attempts: 1,
      usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
      citationIssues: [],
    });
    expect(detail.extraction?.fields.total).toEqual({ value: 195.46, lines: [11] });
    const failed = detail.extraction?.checks.filter((c) => !c.pass).map((c) => c.id);
    expect(failed).toEqual(["validDate:invoiceDate", "warnIfMissing:poNumber"]);
    expect(detail.review).toBeNull();
  });

  it("auto-approves a clean invoice and fails one whose total is wrong", async () => {
    expect((await uploadAndProcess("invoice-ok.txt")).document).toMatchObject({
      status: "auto_approved",
      confidence: 1,
    });
    expect((await uploadAndProcess("invoice-bad-total.txt")).document.status).toBe("failed");
  });

  it("returns the existing document for the same file instead of processing it twice", async () => {
    const first = await upload("invoice-ok.txt");
    await t.idle();
    const again = await upload("invoice-ok.txt");
    expect(again.status).toBe(200);
    expect((again.body as DocumentDto).id).toBe((first.body as DocumentDto).id);
    expect(await t.prisma.document.count()).toBe(1);
    expect(await t.prisma.extraction.count()).toBe(1);
  });

  it("marks the document failed, with no extraction, when processing cannot run", async () => {
    // No saved answer for this file and no API key.
    const detail = await uploadAndProcess("reçu-sans-réponse.txt");
    expect(detail.document).toMatchObject({
      filename: "reçu-sans-réponse.txt",
      status: "failed",
      error: "No ANTHROPIC_API_KEY found",
    });
    expect(detail.extraction).toBeNull();
  });

  it("rejects bad uploads", async () => {
    const unknownUseCase = await upload("invoice-ok.txt", "receipt");
    expect([unknownUseCase.status, errorCode(unknownUseCase)]).toEqual([400, "UNKNOWN_USE_CASE"]);

    const unsupported = await http()
      .post("/documents")
      .field("useCase", "invoice")
      .attach("file", Buffer.from("x"), "photo.png");
    expect([unsupported.status, errorCode(unsupported)]).toEqual([415, "UNSUPPORTED_DOCUMENT"]);

    const empty = await http()
      .post("/documents")
      .field("useCase", "invoice")
      .attach("file", Buffer.from("  \n\n"), "blank.txt");
    expect([empty.status, errorCode(empty)]).toEqual([422, "UNREADABLE_DOCUMENT"]);

    const noFile = await http().post("/documents").field("useCase", "invoice");
    expect([noFile.status, errorCode(noFile)]).toEqual([400, "INVALID_INPUT"]);
    expect(await t.prisma.document.count()).toBe(0);
  });
});

describe("GET /documents", () => {
  it("lists documents newest first", async () => {
    await uploadAndProcess("invoice-ok.txt");
    // On a fast machine both uploads can land in the same millisecond and tie on createdAt.
    vi.setSystemTime(Date.now() + 1000);
    await uploadAndProcess("invoice-old.txt");
    const list = (await http().get("/documents").expect(200)).body as DocumentDto[];
    expect(list.map((d) => d.filename)).toEqual(["invoice-old.txt", "invoice-ok.txt"]);
  });

  it("says which model read each document", async () => {
    await uploadAndProcess("invoice-ok.txt");
    const list = (await http().get("/documents").expect(200)).body as DocumentDto[];
    expect(list.map((d) => d.model)).toEqual(["fake"]);
  });

  it("answers an unknown id with the error shape", async () => {
    const response = await http().get("/documents/does-not-exist").expect(404);
    expect(response.body).toEqual({
      error: { code: "NOT_FOUND", message: 'No document with id "does-not-exist"' },
    });
  });
});

describe("GET /documents/:id/file", () => {
  it("returns the original upload for the browser to show", async () => {
    const filename = "reçu-sans-réponse.txt";
    const { document } = await uploadAndProcess(filename);
    const response = await http().get(`/documents/${document.id}/file`).expect(200);
    expect(response.headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(response.headers["content-disposition"]).toBe(
      `inline; filename*=UTF-8''${encodeURIComponent(filename)}`,
    );
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.text).toBe(await readFile(join(FIXTURES, filename), "utf8"));
  });

  it("answers an unknown id with the error shape", async () => {
    const response = await http().get("/documents/does-not-exist/file").expect(404);
    expect(errorCode(response)).toBe("NOT_FOUND");
  });
});

describe("POST /documents/:id/review", () => {
  it("approves with corrections merged over the extraction, and only once", async () => {
    const { document } = await uploadAndProcess("invoice-old.txt");
    const reviewed = await http()
      .post(`/documents/${document.id}/review`)
      .send({ action: "approve", fields: { poNumber: "BC-9" } })
      .expect(200);
    const detail = reviewed.body as DocumentDetailDto;
    expect(detail.document.status).toBe("approved");
    expect(detail.review).toMatchObject({ action: "approve" });
    expect(detail.review?.fields).toMatchObject({ poNumber: "BC-9", total: 195.46 });

    const again = await http().post(`/documents/${document.id}/review`).send({ action: "reject" });
    expect([again.status, errorCode(again)]).toEqual([409, "NOT_REVIEWABLE"]);
  });

  it("refuses corrections that fail an error-level check, and saves nothing", async () => {
    const { document } = await uploadAndProcess("invoice-ok.txt");
    const response = await http()
      .post(`/documents/${document.id}/review`)
      .send({ action: "approve", fields: { total: 500 } });
    expect([response.status, errorCode(response)]).toEqual([422, "CHECKS_FAILED"]);
    expect((response.body as ErrorBody).error.message).toContain("sumEquals:total");
    expect(await t.prisma.review.count()).toBe(0);
  });

  it("refuses to approve a failed document until its error is fixed", async () => {
    const { document } = await uploadAndProcess("invoice-bad-total.txt");
    const unfixed = await http()
      .post(`/documents/${document.id}/review`)
      .send({ action: "approve" });
    expect(unfixed.status).toBe(422);

    const fixed = await http()
      .post(`/documents/${document.id}/review`)
      .send({ action: "approve", fields: { total: 195.46 } })
      .expect(200);
    expect((fixed.body as DocumentDetailDto).document.status).toBe("approved");
  });

  it("refuses fields that don't match the schema or aren't in the use case", async () => {
    const { document } = await uploadAndProcess("invoice-ok.txt");
    const wrongType = await http()
      .post(`/documents/${document.id}/review`)
      .send({ action: "approve", fields: { total: "lots" } });
    expect([wrongType.status, errorCode(wrongType)]).toEqual([422, "INVALID_FIELDS"]);

    const unknown = await http()
      .post(`/documents/${document.id}/review`)
      .send({ action: "approve", fields: { tip: 5 } });
    expect([unknown.status, errorCode(unknown)]).toEqual([422, "INVALID_FIELDS"]);
  });

  it("rejects a document without checks, and refuses fields on reject", async () => {
    const { document } = await uploadAndProcess("invoice-bad-total.txt");
    const withFields = await http()
      .post(`/documents/${document.id}/review`)
      .send({ action: "reject", fields: { total: 1 } });
    expect([withFields.status, errorCode(withFields)]).toEqual([400, "INVALID_INPUT"]);

    const rejected = await http()
      .post(`/documents/${document.id}/review`)
      .send({ action: "reject" })
      .expect(200);
    expect(rejected.body).toMatchObject({
      document: { status: "rejected" },
      review: { action: "reject", fields: null },
    });
  });

  it("validates the body and refuses documents still processing", async () => {
    // Inserted directly: through the upload, processing could finish before the review.
    const { id } = await t.prisma.document.create({
      data: {
        filename: "pending.txt",
        mimeType: "text/plain",
        hash: "pending",
        useCase: "invoice",
        file: new Uint8Array(),
        lines: ["pending"],
      },
    });
    const processing = await http().post(`/documents/${id}/review`).send({ action: "approve" });
    expect([processing.status, errorCode(processing)]).toEqual([409, "NOT_REVIEWABLE"]);

    const bad = await http().post(`/documents/${id}/review`).send({ action: "maybe" });
    expect([bad.status, errorCode(bad)]).toEqual([400, "INVALID_INPUT"]);
  });
});

describe("GET /use-cases", () => {
  it("describes every use case in usecases/", async () => {
    const response = await http().get("/use-cases").expect(200);
    const useCases = response.body as { name: string; autoApproveAbove: number }[];
    expect(useCases.map((u) => u.name).sort()).toEqual(["invoice", "purchase-order"]);
    expect(response.body).toContainEqual(
      expect.objectContaining({
        name: "invoice",
        autoApproveAbove: 0.9,
        rules: expect.arrayContaining([
          {
            id: "sumEquals:total",
            severity: "error",
            description: "Total equals the sum of subtotal + GST + QST",
          },
        ]) as unknown,
      }),
    );
  });
});

describe("GET /evals", () => {
  it("lists saved runs newest first, filtered by use case", async () => {
    const run = {
      model: "fake",
      promptVersion: "v1",
      fieldResults: [],
      summary: summarize(["total"], []),
    };
    await t.prisma.evalRun.create({
      data: { ...run, useCase: "invoice", createdAt: new Date("2026-11-01") },
    });
    await t.prisma.evalRun.create({
      data: { ...run, useCase: "invoice", createdAt: new Date("2026-11-02") },
    });
    await t.prisma.evalRun.create({ data: { ...run, useCase: "purchase-order" } });

    const all = (await http().get("/evals").expect(200)).body as unknown[];
    expect(all).toHaveLength(3);
    const invoice = (await http().get("/evals?useCase=invoice").expect(200)).body as {
      createdAt: string;
      summary: unknown;
    }[];
    expect(invoice.map((r) => r.createdAt)).toEqual([
      "2026-11-02T00:00:00.000Z",
      "2026-11-01T00:00:00.000Z",
    ]);
    expect(invoice[0]?.summary).toEqual(summarize(["total"], []));
  });
});

describe("importEvalRuns", () => {
  const savedRun = (createdAt: string): EvalRun => ({
    useCase: "invoice",
    model: "fake",
    promptVersion: "v1",
    createdAt,
    documents: [],
    summary: summarize(["total"], []),
  });

  it("loads saved runs into an empty table", async () => {
    const runs = [savedRun("2026-11-01T00:00:00.000Z"), savedRun("2026-11-02T00:00:00.000Z")];
    expect(await importEvalRuns(TEST_DATABASE_URL, runs)).toBe(2);
    const listed = (await http().get("/evals?useCase=invoice").expect(200)).body as {
      createdAt: string;
    }[];
    expect(listed.map((r) => r.createdAt)).toEqual([
      "2026-11-02T00:00:00.000Z",
      "2026-11-01T00:00:00.000Z",
    ]);
  });

  it("adds nothing when the table already has runs, so restarts don't duplicate them", async () => {
    await importEvalRuns(TEST_DATABASE_URL, [savedRun("2026-11-01T00:00:00.000Z")]);
    expect(await importEvalRuns(TEST_DATABASE_URL, [savedRun("2026-11-02T00:00:00.000Z")])).toBe(0);
    expect(await t.prisma.evalRun.count()).toBe(1);
  });
});

describe("GET /export.csv", () => {
  it("exports approved and auto-approved documents, with reviewed values winning", async () => {
    await uploadAndProcess("invoice-ok.txt");
    const old = await uploadAndProcess("invoice-old.txt");
    await uploadAndProcess("invoice-bad-total.txt");
    await http()
      .post(`/documents/${old.document.id}/review`)
      .send({ action: "approve", fields: { poNumber: "=HYPERLINK(1)" } })
      .expect(200);

    const response = await http().get("/export.csv?useCase=invoice").expect(200);
    expect(response.headers["content-type"]).toBe("text/csv; charset=utf-8");
    const [header, ...rows] = response.text.trimEnd().split("\r\n");
    expect(header).toBe(
      "id,filename,status,createdAt,invoiceNumber,invoiceDate,dueDate,vendorName,clientName," +
        "poNumber,currency,lineItems,subtotal,gst,qst,total",
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain(",invoice-ok.txt,auto_approved,");
    expect(rows[0]).toContain(
      '"[{""description"":""Papier A4 (boîte)"",""quantity"":4,""unitPrice"":42.5,""amount"":170}]"',
    );
    // A formula-looking value is defused for spreadsheets.
    expect(rows[1]).toContain(",invoice-old.txt,approved,");
    expect(rows[1]).toContain(",'=HYPERLINK(1),");
  });

  it("limits the export to the requested ids, skipping documents that aren't approved", async () => {
    const ok = await uploadAndProcess("invoice-ok.txt");
    await uploadAndProcess("invoice-old.txt");
    const bad = await uploadAndProcess("invoice-bad-total.txt");

    const one = await http().get(`/export.csv?useCase=invoice&ids=${ok.document.id}`).expect(200);
    expect(one.headers["content-disposition"]).toBe('attachment; filename="invoice-ok.csv"');
    const [, ...rows] = one.text.trimEnd().split("\r\n");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain(",invoice-ok.txt,");

    const mixed = await http()
      .get(`/export.csv?useCase=invoice&ids=${ok.document.id},${bad.document.id}`)
      .expect(200);
    expect(mixed.headers["content-disposition"]).toBe('attachment; filename="invoice.csv"');
    expect(mixed.text.trimEnd().split("\r\n")).toHaveLength(2);
  });

  it("rejects ids that aren't document ids", async () => {
    const response = await http().get("/export.csv?useCase=invoice&ids=1,2");
    expect([response.status, errorCode(response)]).toEqual([400, "INVALID_INPUT"]);
  });

  it("requires a known use case", async () => {
    const missing = await http().get("/export.csv");
    expect([missing.status, errorCode(missing)]).toEqual([400, "INVALID_INPUT"]);
    const unknown = await http().get("/export.csv?useCase=receipt");
    expect([unknown.status, errorCode(unknown)]).toEqual([400, "UNKNOWN_USE_CASE"]);
  });
});
