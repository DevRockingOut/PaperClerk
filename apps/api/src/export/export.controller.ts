import { Controller, Get, Inject, Query, Res } from "@nestjs/common";
import type { Response } from "express";
import { toPlainData, z, type FieldSpec } from "@paperclerk/core";
import { parseInput } from "../errors";
import { extractedFieldsSchema, plainFieldsSchema } from "../prisma/json";
import { PrismaService } from "../prisma/prisma.service";
import { UseCasesService } from "../use-cases/use-cases.service";
import { toCsv } from "./csv";

// Required: each use case has its own columns.
const exportQuery = z.object({ useCase: z.string().min(1) });

@Controller()
export class ExportController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UseCasesService) private readonly useCases: UseCasesService,
  ) {}

  /** One row per approved or auto-approved document. Reviewed values win; line items are a JSON cell. */
  @Get("export.csv")
  async exportCsv(
    @Query() query: unknown,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const useCase = this.useCases.require(parseInput(exportQuery, query).useCase);
    const documents = await this.prisma.document.findMany({
      where: { useCase: useCase.name, status: { in: ["approved", "auto_approved"] } },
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
    response.setHeader("Content-Disposition", `attachment; filename="${useCase.name}.csv"`);
    return toCsv(["id", "filename", "status", "createdAt", ...fieldNames], rows);
  }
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
