// Regular, non-breaking and narrow non-breaking spaces: French documents
// use all three as thousands separators.
const SPACE = "[ \\u00a0\\u202f]";

// Order matters: grouped forms are tried before the plain fallback so
// "1 250,00" is read as one number, not "1" and "250,00".
const NUMBER_TOKEN = new RegExp(
  [
    `\\d{1,3}(?:${SPACE}\\d{3})+(?:[.,]\\d+)?`, // 1 250,00 / 1 250.00
    `\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?`, // 1,250.00
    `\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?`, // 1.250,00
    `\\d+(?:[.,]\\d+)?`, // 1250,00 / 1250.00 / 1250
  ].join("|"),
  "g",
);

const MINUS_BEFORE = /[-−]\s*$/;

/**
 * Every value a number token could mean. A single separator followed by
 * exactly three digits ("1,250") is ambiguous: thousands in English,
 * decimals in French. Both readings are returned.
 */
function readings(token: string): number[] {
  const compact = token.replace(new RegExp(SPACE, "g"), "");
  const lastComma = compact.lastIndexOf(",");
  const lastDot = compact.lastIndexOf(".");

  if (lastComma === -1 && lastDot === -1) return [Number(compact)];

  if (lastComma !== -1 && lastDot !== -1) {
    // Both present: the last one is the decimal separator.
    const decimal = lastComma > lastDot ? "," : ".";
    const thousands = decimal === "," ? "." : ",";
    return [Number(compact.split(thousands).join("").replace(decimal, "."))];
  }

  const separator = lastComma !== -1 ? "," : ".";
  const parts = compact.split(separator);
  const asThousands = Number(parts.join(""));
  if (parts.length > 2) return [asThousands];

  const asDecimal = Number(compact.replace(separator, "."));
  const fractionDigits = parts[1]?.length ?? 0;
  return fractionDigits === 3 ? [asThousands, asDecimal] : [asDecimal];
}

/**
 * Parses one amount written in English or French format and returns its
 * most likely value: "1 250,00 $" → 1250, "$1,250.00" → 1250.
 * Returns null when the text holds no number.
 */
export function parseNumber(text: string): number | null {
  const match = new RegExp(NUMBER_TOKEN.source).exec(text);
  if (!match) return null;
  const [value] = readings(match[0]);
  if (value === undefined) return null;
  const negative = MINUS_BEFORE.test(text.slice(0, match.index));
  return negative ? -value : value;
}

/**
 * Every number a line could contain, for citation checks. It is
 * deliberately generous: ambiguous separators give both readings, the
 * pieces of a space-grouped number are also returned ("2 100,00" may be a
 * quantity followed by a price), and signed numbers are returned with and
 * without their sign.
 */
export function extractNumbers(line: string): number[] {
  const found = new Set<number>();
  for (const match of line.matchAll(NUMBER_TOKEN)) {
    const negative = MINUS_BEFORE.test(line.slice(0, match.index));
    const tokens = [match[0], ...match[0].split(new RegExp(SPACE))];
    for (const token of tokens) {
      for (const value of readings(token)) {
        found.add(value);
        if (negative) found.add(-value);
      }
    }
  }
  return [...found];
}

/** Monetary comparisons tolerate one cent of rounding. */
export const AMOUNT_TOLERANCE = 0.01;

export function amountsEqual(a: number, b: number): boolean {
  // The epsilon absorbs floating-point error, e.g. 0.1 + 0.2.
  return Math.abs(a - b) <= AMOUNT_TOLERANCE + 1e-9;
}
