import { HttpStatus, Inject, Injectable } from "@nestjs/common";
import { runRules, toPlainData, z, type UseCase } from "@paperclerk/core";
import { Prisma } from "../generated/prisma/client.ts";
import { toDetailDto, type DocumentDetailDto } from "../documents/document.dto";
import { notFound } from "../documents/documents.service";
import { ApiError } from "../errors";
import { extractedFieldsSchema, toJson } from "../prisma/json";
import { PrismaService } from "../prisma/prisma.service";
import { UseCasesService } from "../use-cases/use-cases.service";

export const reviewBody = z.object({
  action: z.enum(["approve", "reject"]),
  /** Corrected plain values, merged over the extracted ones. */
  fields: z.record(z.string(), z.unknown()).optional(),
});

export type ReviewInput = z.infer<typeof reviewBody>;

const REVIEWABLE = new Set(["auto_approved", "needs_review", "failed"]);

@Injectable()
export class ReviewsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UseCasesService) private readonly useCases: UseCasesService,
  ) {}

  async review(documentId: string, input: ReviewInput): Promise<DocumentDetailDto> {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: { extraction: true },
    });
    if (!document) throw notFound(documentId);
    if (!REVIEWABLE.has(document.status)) {
      throw new ApiError(
        HttpStatus.CONFLICT,
        "NOT_REVIEWABLE",
        `Document is ${document.status}; only auto_approved, needs_review and failed documents can be reviewed`,
      );
    }

    if (input.action === "reject" && input.fields !== undefined) {
      throw new ApiError(
        HttpStatus.BAD_REQUEST,
        "INVALID_INPUT",
        "fields can only be sent with action approve",
      );
    }

    let approved: ReturnType<typeof checkApproval> | null = null;
    if (input.action === "approve") {
      const useCase = this.useCases.find(document.useCase);
      if (!useCase) throw new Error(`Use case "${document.useCase}" no longer exists`);
      const extracted = document.extraction?.fields ?? null;
      const base = extracted === null ? {} : toPlainData(extractedFieldsSchema.parse(extracted));
      approved = checkApproval(useCase, { ...base, ...input.fields });
    }

    try {
      await this.prisma.$transaction([
        this.prisma.review.create({
          data: {
            documentId,
            action: input.action,
            fields: approved ? toJson(approved.fields) : Prisma.DbNull,
            checks: approved ? toJson(approved.checks) : Prisma.DbNull,
          },
        }),
        this.prisma.document.update({
          where: { id: documentId },
          data: { status: input.action === "approve" ? "approved" : "rejected" },
        }),
      ]);
    } catch (error) {
      // Two reviews sent at once: the review's unique documentId stops the second.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ApiError(HttpStatus.CONFLICT, "NOT_REVIEWABLE", "Document was already reviewed");
      }
      throw error;
    }

    const reviewed = await this.prisma.document.findUniqueOrThrow({
      where: { id: documentId },
      include: { extraction: true, review: true },
    });
    return toDetailDto(reviewed);
  }
}

/**
 * Runs the final values through the schema and the rules again. A person may
 * approve over warnings, but not data that is definitely wrong.
 */
function checkApproval(useCase: UseCase, merged: Record<string, unknown>) {
  const unknownFields = Object.keys(merged).filter(
    (name) => !useCase.fields.some((field) => field.name === name),
  );
  if (unknownFields.length > 0) {
    throw new ApiError(
      HttpStatus.UNPROCESSABLE_ENTITY,
      "INVALID_FIELDS",
      `Unknown fields for ${useCase.name}: ${unknownFields.join(", ")}`,
    );
  }
  const parsed = useCase.schema.safeParse(merged);
  if (!parsed.success) {
    throw new ApiError(
      HttpStatus.UNPROCESSABLE_ENTITY,
      "INVALID_FIELDS",
      z.prettifyError(parsed.error),
    );
  }
  const checks = runRules(useCase.rules, parsed.data);
  const errors = checks.filter((check) => check.severity === "error" && !check.pass);
  if (errors.length > 0) {
    throw new ApiError(
      HttpStatus.UNPROCESSABLE_ENTITY,
      "CHECKS_FAILED",
      errors.map((check) => `${check.id}: ${check.detail}`).join("; "),
    );
  }
  return { fields: parsed.data, checks };
}
