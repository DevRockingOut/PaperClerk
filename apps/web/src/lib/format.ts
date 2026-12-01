export function formatPercent(rate: number | null, digits = 0): string {
  return rate === null ? "—" : `${(rate * 100).toFixed(digits)}%`;
}

export function formatConfidence(confidence: number | null): string {
  return confidence === null ? "—" : confidence.toFixed(2);
}

export function formatUsd(amount: number): string {
  // Per-document costs are fractions of a cent.
  return `$${amount.toFixed(amount < 0.01 ? 4 : 2)}`;
}

export function formatMs(ms: number): string {
  return ms < 1000 ? `${String(Math.round(ms))} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
