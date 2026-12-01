/**
 * Splits text into the numbered lines the model cites and the Review page shows:
 * trailing spaces trimmed, blank lines dropped. Line N is `lines[N - 1]`.
 */
export function toLines(text: string): string[] {
  return text
    .split(/\r\n|\r|\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== "");
}

/** Renders lines as "1: text" so the model can cite them by number. */
export function formatNumberedLines(lines: readonly string[]): string {
  return lines.map((line, index) => `${String(index + 1)}: ${line}`).join("\n");
}
