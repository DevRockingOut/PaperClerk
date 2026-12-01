import PostalMime, { type Address } from "postal-mime";
import { extractText } from "unpdf";
import { toLines } from "./lines";

export const SUPPORTED_EXTENSIONS = [".pdf", ".txt", ".eml"] as const;

export class UnsupportedDocumentError extends Error {
  constructor(filename: string) {
    super(`Unsupported document "${filename}": expected one of ${SUPPORTED_EXTENSIONS.join(", ")}`);
    this.name = "UnsupportedDocumentError";
  }
}

function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? "" : filename.slice(dot).toLowerCase();
}

async function pdfText(bytes: Uint8Array): Promise<string> {
  // unpdf may detach the buffer it is given, so it gets a copy.
  const { text } = await extractText(new Uint8Array(bytes), { mergePages: true });
  return text;
}

function formatAddress(address: Address | undefined): string | null {
  if (!address) return null;
  const mailboxes = address.group ?? [address];
  return mailboxes.map((m) => (m.name ? `${m.name} <${m.address}>` : m.address)).join(", ");
}

// Good enough for invoice emails sent as HTML only; layout is not preserved.
function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<\/t[dh]>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

async function emlText(bytes: Uint8Array): Promise<string> {
  const email = await PostalMime.parse(bytes);
  // Headers are kept: the sender and subject often name the vendor and invoice number.
  const headers = [
    ["From", formatAddress(email.from)],
    ["Subject", email.subject ?? null],
    ["Date", email.date ?? null],
  ]
    .filter(([, value]) => value)
    .map(([name, value]) => `${name ?? ""}: ${value ?? ""}`);
  const body = email.text ?? (email.html ? htmlToText(email.html) : "");
  return [...headers, body].join("\n");
}

/** Turns an uploaded file into numbered lines. The file type comes from its extension. */
export async function readDocument(bytes: Uint8Array, filename: string): Promise<string[]> {
  switch (extensionOf(filename)) {
    case ".pdf":
      return toLines(await pdfText(bytes));
    case ".txt":
      return toLines(new TextDecoder("utf-8").decode(bytes));
    case ".eml":
      return toLines(await emlText(bytes));
    default:
      throw new UnsupportedDocumentError(filename);
  }
}
