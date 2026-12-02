import type { DocumentDetail, DocumentSummary, EvalRun, ReviewRequest, UseCaseInfo } from "./types";

/** The Vite dev server proxies /api to the NestJS API. */
const BASE = "/api";

/** An error response from the API: `{ error: { code, message } }`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function isErrorBody(body: unknown): body is { error: { code: string; message: string } } {
  if (typeof body !== "object" || body === null || !("error" in body)) return false;
  const { error } = body;
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    "message" in error &&
    typeof error.message === "string"
  );
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, init);
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (isErrorBody(body)) throw new ApiError(response.status, body.error.code, body.error.message);
    throw new ApiError(
      response.status,
      "HTTP_ERROR",
      `Request failed (${String(response.status)})`,
    );
  }
  return body as T;
}

export const api = {
  listDocuments: () => request<DocumentSummary[]>("/documents"),

  getDocument: (id: string) => request<DocumentDetail>(`/documents/${encodeURIComponent(id)}`),

  uploadDocument: (file: File, useCase: string) => {
    const form = new FormData();
    form.append("useCase", useCase);
    form.append("file", file);
    return request<DocumentSummary>("/documents", { method: "POST", body: form });
  },

  reviewDocument: (id: string, review: ReviewRequest) =>
    request<DocumentDetail>(`/documents/${encodeURIComponent(id)}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(review),
    }),

  listUseCases: () => request<UseCaseInfo[]>("/use-cases"),

  listEvals: (useCase: string) =>
    request<EvalRun[]>(`/evals?useCase=${encodeURIComponent(useCase)}`),

  /** A URL, not a fetch: the browser opens the original in its own viewer. */
  documentFileUrl: (id: string) => `${BASE}/documents/${encodeURIComponent(id)}/file`,

  /** A URL, not a fetch: the browser downloads the file through a plain link. */
  exportCsvUrl: (useCase: string, ids: readonly string[]) =>
    `${BASE}/export.csv?${new URLSearchParams({ useCase, ids: ids.join(",") }).toString()}`,
};
