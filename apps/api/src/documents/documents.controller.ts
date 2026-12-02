import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Inject,
  Param,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { z } from "@paperclerk/core";
import { ApiError, parseInput } from "../errors";
import type { DocumentDetailDto, DocumentDto } from "./document.dto";
import { DocumentsService } from "./documents.service";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const uploadBody = z.object({ useCase: z.string().min(1) });

@Controller("documents")
export class DocumentsController {
  constructor(@Inject(DocumentsService) private readonly documents: DocumentsService) {}

  /** multipart/form-data: `file` and `useCase`. 201 when new, 200 with the existing document for a duplicate. */
  @Post()
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  async upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ): Promise<DocumentDto> {
    if (!file) {
      throw new ApiError(HttpStatus.BAD_REQUEST, "INVALID_INPUT", 'Missing the "file" field');
    }
    const { useCase } = parseInput(uploadBody, body);
    const { document, created } = await this.documents.upload(
      // Multer reads multipart filenames as latin1; browsers and curl send UTF-8.
      {
        filename: Buffer.from(file.originalname, "latin1").toString("utf8"),
        bytes: new Uint8Array(file.buffer),
      },
      useCase,
    );
    response.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return document;
  }

  @Get()
  list(): Promise<DocumentDto[]> {
    return this.documents.list();
  }

  @Get(":id")
  detail(@Param("id") id: string): Promise<DocumentDetailDto> {
    return this.documents.detail(id);
  }

  /** The original upload, shown in the browser (inline) rather than downloaded. */
  @Get(":id/file")
  async file(
    @Param("id") id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { filename, mimeType, bytes } = await this.documents.file(id);
    // The bytes come from an upload: never let the browser guess a more dangerous type.
    response.setHeader("X-Content-Type-Options", "nosniff");
    return new StreamableFile(bytes, {
      type: mimeType === "text/plain" ? "text/plain; charset=utf-8" : mimeType,
      disposition: `inline; filename*=UTF-8''${encodeURIComponent(filename)}`,
      length: bytes.length,
    });
  }
}
