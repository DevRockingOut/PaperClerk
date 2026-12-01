import { normalizeText } from "./text";

const MONTHS: Record<string, number> = {
  // English
  january: 1,
  jan: 1,
  february: 2,
  feb: 2,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  may: 5,
  june: 6,
  jun: 6,
  july: 7,
  jul: 7,
  august: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  october: 10,
  oct: 10,
  november: 11,
  nov: 11,
  december: 12,
  dec: 12,
  // French (accents are stripped before lookup)
  janvier: 1,
  janv: 1,
  fevrier: 2,
  fevr: 2,
  fev: 2,
  mars: 3,
  avril: 4,
  avr: 4,
  mai: 5,
  juin: 6,
  juillet: 7,
  juil: 7,
  aout: 8,
  septembre: 9,
  octobre: 10,
  novembre: 11,
  decembre: 12,
};

// 2026-11-12, 2026/11/12
const ISO = /\b(?<year>\d{4})[-/](?<month>\d{1,2})[-/](?<day>\d{1,2})\b/g;
// 12/11/2026: "first" and "second" because either may be the day.
const NUMERIC = /\b(?<first>\d{1,2})[/.-](?<second>\d{1,2})[/.-](?<year>\d{4})\b/g;
// 12 novembre 2026, 1er mai 2026
const DAY_MONTH_YEAR = /\b(?<day>\d{1,2})(?:er)?\s+(?<month>[a-z]+)\.?\s+(?<year>\d{4})\b/g;
// Nov 12, 2026, November 12th, 2026
const MONTH_DAY_YEAR =
  /\b(?<month>[a-z]+)\.?\s+(?<day>\d{1,2})(?:st|nd|rd|th)?,?\s+(?<year>\d{4})\b/g;

/** "YYYY-MM-DD" if the parts form a real calendar date, otherwise null. */
function toIsoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  const valid =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return valid ? date.toISOString().slice(0, 10) : null;
}

/**
 * Every calendar date a line could contain, as ISO strings. "12/11/2026"
 * returns both 2026-11-12 and 2026-12-11: without knowing the document's
 * convention, either reading is accepted.
 */
export function extractDates(line: string): string[] {
  const text = normalizeText(line);
  const found = new Set<string>();
  const add = (date: string | null): void => {
    if (date) found.add(date);
  };

  // A missing group gives Number(undefined) = NaN, which toIsoDate rejects.
  for (const { groups } of text.matchAll(ISO)) {
    add(toIsoDate(Number(groups?.year), Number(groups?.month), Number(groups?.day)));
  }
  for (const { groups } of text.matchAll(NUMERIC)) {
    const year = Number(groups?.year);
    const first = Number(groups?.first);
    const second = Number(groups?.second);
    add(toIsoDate(year, second, first)); // day/month
    add(toIsoDate(year, first, second)); // month/day
  }
  for (const regex of [DAY_MONTH_YEAR, MONTH_DAY_YEAR]) {
    for (const { groups } of text.matchAll(regex)) {
      const month = MONTHS[groups?.month ?? ""];
      if (month) add(toIsoDate(Number(groups?.year), month, Number(groups?.day)));
    }
  }
  return [...found];
}
