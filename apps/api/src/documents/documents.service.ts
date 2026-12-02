import { createHash } from "node:crypto";
import { extname } from "node:path";
import { HttpStatus, Inject, Injectable } from "@nestjs/common";
import { readDocument, UnsupportedDocumentError } from "@paperclerk/core";
import { Prisma } from "../generated/prisma/client.ts";
import { ApiError } from "../errors";
import { PrismaService } from "../prisma/prisma.service";
import { UseCasesService } from "../use-cases/use-cases.service";
import { DocumentProcessor } from "./document-processor";
import {
  toDetailDto,
  toDocumentDto,
  type DocumentDetailDto,
  type DocumentDto,
} from "./document.dto";

export interface UploadedDocument {
  filename: string;
  bytes: Uint8Array<ArrayBuffer>;
}

// From the extension, which is also what decides how the file is read; the
// client's Content-Type is often missing or generic.
const MIME_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".eml": "message/rfc822",
};

@Injectable()
export class DocumentsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UseCasesService) private readonly useCases: UseCasesService,
    @Inject(DocumentProcessor) private readonly processor: DocumentProcessor,
  ) {}

  /** Saves the file and starts processing. `created` is false when the same file was already uploaded. */
  async upload(
    file: UploadedDocument,
    useCaseName: string,
  ): Promise<{ document: DocumentDto; created: boolean }> {
    this.useCases.require(useCaseName);
    const hash = createHash("sha256").update(file.bytes).digest("hex");

    const existing = await this.prisma.document.findUnique({
      where: { hash },
      include: { extraction: { select: { model: true } } },
    });
    if (existing) return { document: toDocumentDto(existing), created: false };

    const lines = await readLines(file);
    try {
      const document = await this.prisma.document.create({
        data: {
          filename: file.filename,
          mimeType: MIME_TYPES[extname(file.filename).toLowerCase()] ?? "application/octet-stream",
          hash,
          useCase: useCaseName,
          file: file.bytes,
          lines,
        },
      });
      this.processor.enqueue(document.id);
      return { document: toDocumentDto(document), created: true };
    } catch (error) {
      // The same file uploaded twice at once: the second insert loses the race.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const winner = await this.prisma.document.findUniqueOrThrow({ where: { hash } });
        return { document: toDocumentDto(winner), created: false };
      }
      throw error;
    }
  }

  async list(): Promise<DocumentDto[]> {
    const documents = await this.prisma.document.findMany({
      orderBy: { createdAt: "desc" },
      include: { extraction: { select: { model: true } } },
    });
    return documents.map(toDocumentDto);
  }

  async detail(id: string): Promise<DocumentDetailDto> {
    const document = await this.prisma.document.findUnique({
      where: { id },
      include: { extraction: true, review: true },
    });
    if (!document) throw notFound(id);
    return toDetailDto(document);
  }

  /** The uploaded file as stored, so people can compare the extraction with the original. */
  async file(id: string): Promise<{ filename: string; mimeType: string; bytes: Uint8Array }> {
    const document = await this.prisma.document.findUnique({
      where: { id },
      select: { filename: true, mimeType: true, file: true },
    });
    if (!document) throw notFound(id);
    return { filename: document.filename, mimeType: document.mimeType, bytes: document.file };
  }
}

export function notFound(id: string): ApiError {
  return new ApiError(HttpStatus.NOT_FOUND, "NOT_FOUND", `No document with id "${id}"`);
}

async function readLines(file: UploadedDocument): Promise<string[]> {
  let lines: string[];
  try {
    lines = await readDocument(file.bytes, file.filename);
  } catch (error) {
    if (error instanceof UnsupportedDocumentError) {
      throw new ApiError(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "UNSUPPORTED_DOCUMENT", error.message);
    }
    const reason = error instanceof Error ? error.message : String(error);
    throw new ApiError(
      HttpStatus.UNPROCESSABLE_ENTITY,
      "UNREADABLE_DOCUMENT",
      `Could not read "${file.filename}": ${reason}`,
    );
  }
  if (lines.length === 0) {
    throw new ApiError(
      HttpStatus.UNPROCESSABLE_ENTITY,
      "UNREADABLE_DOCUMENT",
      `No text found in "${file.filename}". Scanned documents aren't supported yet.`,
    );
  }
  return lines;
}
