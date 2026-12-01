import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { formatNumberedLines, toLines } from "../src/document/lines";
import { readDocument, UnsupportedDocumentError } from "../src/document/read";

const encode = (text: string) => new TextEncoder().encode(text);

describe("toLines", () => {
  it("trims trailing spaces, drops blank lines and handles every line ending", () => {
    expect(toLines("  Total  \r\n\r\n   \nTPS 5 %\rTVQ\n")).toEqual(["  Total", "TPS 5 %", "TVQ"]);
  });

  it("numbers lines from 1", () => {
    expect(formatNumberedLines(["a", "b"])).toBe("1: a\n2: b");
  });
});

describe("readDocument", () => {
  it("reads a .txt file as UTF-8", async () => {
    const lines = await readDocument(encode("Facture n° 12\n\nÉchéance : 12/11/2026\n"), "a.TXT");
    expect(lines).toEqual(["Facture n° 12", "Échéance : 12/11/2026"]);
  });

  it("reads the text of a PDF, one line per printed row", async () => {
    const pdf = await readFile(new URL("../../../samples/invoice-sample.pdf", import.meta.url));
    const lines = await readDocument(pdf, "invoice-sample.pdf");
    expect(lines[0]).toBe("Bureautique Laval inc.");
    expect(lines).toContain("Total (CAD) 1 839,58 $");
  });

  it("reads an .eml: headers, then the decoded text body", async () => {
    const eml = [
      "From: Bureautique Laval <factures@bureautique.example>",
      "Subject: =?utf-8?Q?Facture_F-2026-118?=",
      "Date: Thu, 12 Nov 2026 10:00:00 -0500",
      "MIME-Version: 1.0",
      'Content-Type: multipart/alternative; boundary="b"',
      "",
      "--b",
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: quoted-printable",
      "",
      "Total : 1 839,58 $ =C3=A0 payer",
      "--b",
      "Content-Type: text/html; charset=utf-8",
      "",
      "<p>ignored</p>",
      "--b--",
      "",
    ].join("\r\n");
    const lines = await readDocument(encode(eml), "facture.eml");
    expect(lines[0]).toBe("From: Bureautique Laval <factures@bureautique.example>");
    expect(lines[1]).toBe("Subject: Facture F-2026-118");
    expect(lines[2]).toMatch(/^Date: /);
    expect(lines).toContain("Total : 1 839,58 $ à payer");
    expect(lines.join("\n")).not.toContain("ignored");
  });

  it("falls back to the HTML body of an .eml that has no text part", async () => {
    const eml = [
      "Subject: Facture",
      "Content-Type: text/html; charset=utf-8",
      "",
      "<table><tr><td>Total</td><td>1&nbsp;839,58 $</td></tr></table><p>Merci</p>",
      "",
    ].join("\r\n");
    const lines = await readDocument(encode(eml), "facture.eml");
    expect(lines).toEqual(["Subject: Facture", "Total 1 839,58 $", "Merci"]);
  });

  it("rejects other file types", async () => {
    await expect(readDocument(encode(""), "scan.png")).rejects.toBeInstanceOf(
      UnsupportedDocumentError,
    );
  });
});
