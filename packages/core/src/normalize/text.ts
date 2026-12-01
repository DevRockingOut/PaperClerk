/**
 * Makes text comparable across OCR noise and typing habits:
 * case, accents (é → e) and runs of whitespace are ignored.
 */
export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
