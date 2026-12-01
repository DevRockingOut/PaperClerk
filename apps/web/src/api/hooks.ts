import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";
import type { DocumentDetail, ReviewRequest } from "./types";

// Fast while something is being processed, slow otherwise so documents
// uploaded from elsewhere (curl, another tab) still show up.
const PROCESSING_POLL_MS = 1500;
const IDLE_POLL_MS = 10_000;

export const keys = {
  documents: ["documents"] as const,
  document: (id: string) => ["documents", id] as const,
  useCases: ["use-cases"] as const,
  evals: (useCase: string) => ["evals", useCase] as const,
};

export function useDocuments() {
  return useQuery({
    queryKey: keys.documents,
    queryFn: api.listDocuments,
    refetchInterval: (query) =>
      query.state.data?.some((d) => d.status === "processing") ? PROCESSING_POLL_MS : IDLE_POLL_MS,
  });
}

export function useDocument(id: string) {
  return useQuery({
    queryKey: keys.document(id),
    queryFn: () => api.getDocument(id),
    refetchInterval: (query) =>
      query.state.data?.document.status === "processing" ? PROCESSING_POLL_MS : false,
  });
}

export function useUseCases() {
  // Use cases are loaded once when the API starts.
  return useQuery({ queryKey: keys.useCases, queryFn: api.listUseCases, staleTime: Infinity });
}

export function useEvals(useCase: string | undefined) {
  return useQuery({
    queryKey: keys.evals(useCase ?? ""),
    queryFn: () => api.listEvals(useCase ?? ""),
    enabled: useCase !== undefined,
  });
}

export function useUpload() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ file, useCase }: { file: File; useCase: string }) =>
      api.uploadDocument(file, useCase),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.documents }),
  });
}

export function useReview(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (review: ReviewRequest) => api.reviewDocument(id, review),
    onSuccess: (detail: DocumentDetail) => {
      queryClient.setQueryData(keys.document(id), detail);
      return queryClient.invalidateQueries({ queryKey: keys.documents, exact: true });
    },
  });
}
