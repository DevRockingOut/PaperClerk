import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Response } from "express";
import { z } from "@paperclerk/core";

export interface ErrorBody {
  error: { code: string; message: string };
}

/** An expected failure, returned as `{ error: { code, message } }`. */
export class ApiError extends HttpException {
  constructor(status: HttpStatus, code: string, message: string) {
    super({ error: { code, message } } satisfies ErrorBody, status);
  }
}

/** Parses request input with Zod, turning a failure into a 400. */
export function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ApiError(HttpStatus.BAD_REQUEST, "INVALID_INPUT", z.prettifyError(result.error));
  }
  return result.data;
}

/** Gives every error, including Nest's own (404 route, 413 upload), the same shape. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const { status, body } = this.toBody(exception);
    response.status(status).json(body);
  }

  private toBody(exception: unknown): { status: number; body: ErrorBody } {
    if (exception instanceof ApiError) {
      return { status: exception.getStatus(), body: exception.getResponse() as ErrorBody };
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      // Reverse enum lookup: undefined for a status Nest has no name for.
      const name: string | undefined = HttpStatus[status];
      const code = name ?? "HTTP_ERROR";
      return { status, body: { error: { code, message: exception.message } } };
    }
    this.logger.error(exception);
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: { error: { code: "INTERNAL_ERROR", message: "Something went wrong" } },
    };
  }
}
