import { Controller, Get, Inject, Query, Res } from "@nestjs/common";
import type { Response } from "express";
import { toPlainData, z, type FieldSpec } from "@paperclerk/core";
import { parseInput } from "../errors";
import { extractedFieldsSchema, plainFieldsSchema } from "../prisma/json";
import { PrismaService } from "../prisma/prisma.service";
import { UseCasesService } from "../use-cases/use-cases.service";
import { toCsv } from "./csv";

const exportQuery = z.object({
  // Required: each use case has its own columns.
  useCase: z.string().min(1),
  // Optional comma-separated document ids; without it, every exportable document is included.
  ids: z
    .string()
    .transform((value) => value.split(","))
    .pipe(z.array(z.uuid()).min(1))
    .optional(),
});

@Controller()
export class ExportController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UseCasesService) private readonly useCases: UseCasesService,
  ) {}

  /**
   * One row per approved or auto-approved document, optionally limited to `ids`
   * (ids that aren't exportable are skipped). Reviewed values win; line items are a JSON cell.
   */
  @Get("export.csv")
  async exportCsv(
    @Query() query: unknown,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const input = parseInput(exportQuery, query);
    const useCase = this.useCases.require(input.useCase);
    const documents = await this.prisma.document.findMany({
      where: {
        useCase: useCase.name,
        status: { in: ["approved", "auto_approved"] },
        ...(input.ids && { id: { in: input.ids } }),
      },
      include: { extraction: true, review: true },
      orderBy: { createdAt: "asc" },
    });

    const fieldNames = useCase.fields.map((field) => field.name);
    const rows = documents.map((document) => {
      const values = finalValues(document.review?.fields, document.extraction?.fields);
      return [
        document.id,
        document.filename,
        document.status,
        document.createdAt.toISOString(),
        ...useCase.fields.map((field) => cellValue(field, values[field.name])),
      ];
    });

    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="${csvFilename(useCase.name, input.ids, documents)}"`,
    );
    return toCsv(["id", "filename", "status", "createdAt", ...fieldNames], rows);
  }
}

/** A single requested document is named after its file (018.pdf → 018.csv); anything else after the use case. */
function csvFilename(
  useCaseName: string,
  ids: string[] | undefined,
  documents: { filename: string }[],
): string {
  const [only] = documents;
  if (ids?.length !== 1 || documents.length !== 1 || !only) return `${useCaseName}.csv`;
  // The upload's name goes into a quoted header value, so keep only safe characters.
  const stem = only.filename.replace(/\.[^.]*$/, "").replace(/[^\w.-]/g, "_");
  return `${stem || useCaseName}.csv`;
}

/** Postgres jsonb reorders object keys, so line items are rebuilt in the use case's field order. */
function cellValue(field: FieldSpec, value: unknown): unknown {
  if (field.kind !== "items" || !Array.isArray(value)) return value;
  return value.map((item: unknown) => {
    const record = plainFieldsSchema.parse(item);
    return Object.fromEntries(field.itemFields.map(({ name }) => [name, record[name] ?? null]));
  });
}

function finalValues(reviewed: unknown, extracted: unknown): Record<string, unknown> {
  if (reviewed !== null && reviewed !== undefined) return plainFieldsSchema.parse(reviewed);
  if (extracted !== null && extracted !== undefined) {
    return toPlainData(extractedFieldsSchema.parse(extracted));
  }
  return {};
}
