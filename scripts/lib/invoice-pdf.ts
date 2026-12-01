import PDFDocument from "pdfkit";
import type { InvoiceSpec, Lang } from "./invoice-data";

// Labels printed on the documents. The generator also uses them to find the
// line a value was printed on when it writes the saved answers.
export const LABELS = {
  fr: {
    invoice: "FACTURE",
    receipt: "REÇU",
    number: "Facture n°",
    receiptNumber: "Reçu n°",
    date: "Date",
    dueDate: "Échéance",
    billTo: "Facturé à",
    po: "Bon de commande",
    description: "Description",
    quantity: "Qté",
    unitPrice: "Prix unitaire",
    amount: "Montant",
    subtotal: "Sous-total",
    gst: "TPS (5 %)",
    qst: "TVQ (9,975 %)",
    total: "Total CAD",
    amountDue: "Montant dû (CAD)",
    taxNumbers: "TPS : 812345678 RT0001 · TVQ : 1223456789 TQ0001",
    thanks: "Merci de votre confiance!",
    terms: (days: number) => `Payable dans les ${String(days)} jours.`,
  },
  en: {
    invoice: "INVOICE",
    receipt: "RECEIPT",
    number: "Invoice #",
    receiptNumber: "Receipt #",
    date: "Date",
    dueDate: "Due date",
    billTo: "Bill to",
    po: "PO number",
    description: "Description",
    quantity: "Qty",
    unitPrice: "Unit price",
    amount: "Amount",
    subtotal: "Subtotal",
    gst: "GST (5%)",
    qst: "QST (9.975%)",
    total: "Total (CAD)",
    amountDue: "Amount due (CAD)",
    taxNumbers: "GST No. 812345678 RT0001 · QST No. 1223456789 TQ0001",
    thanks: "Thank you for your business!",
    terms: (days: number) => `Payment due within ${String(days)} days.`,
  },
} as const;

const MONTHS: Record<Lang, string[]> = {
  fr: [
    "janvier",
    "février",
    "mars",
    "avril",
    "mai",
    "juin",
    "juillet",
    "août",
    "septembre",
    "octobre",
    "novembre",
    "décembre",
  ],
  en: [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ],
};

const NBSP = " ";

/**
 * Four styles per language. Numeric dates are only used when the day is above
 * 12, so day/month order is never ambiguous to a reader.
 */
export function formatDate(iso: string, lang: Lang, style: number): string {
  const [year = "", month = "", day = ""] = iso.split("-");
  const d = Number(day);
  const monthName = MONTHS[lang][Number(month) - 1] ?? "";
  const numeric = d > 12 && style === 2;
  if (style === 3) return iso;
  if (lang === "fr") {
    if (numeric) return `${day}/${month}/${year}`;
    return `${d === 1 ? "1er" : String(d)} ${monthName} ${year}`;
  }
  if (numeric) return `${month}/${day}/${year}`;
  return style === 1
    ? `${monthName.slice(0, 3)} ${String(d)}, ${year}`
    : `${monthName} ${String(d)}, ${year}`;
}

/** "1 250,00 $" in French, "$1,250.00" in English. */
export function formatMoney(amount: number, lang: Lang): string {
  const [whole = "0", cents = "00"] = Math.abs(amount).toFixed(2).split(".");
  const sign = amount < 0 ? "-" : "";
  if (lang === "fr") {
    return `${sign}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)},${cents}${NBSP}$`;
  }
  return `${sign}$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
}

function formatQuantity(quantity: number, lang: Lang): string {
  const text = String(quantity);
  return lang === "fr" ? text.replace(".", ",") : text;
}

type Doc = PDFKit.PDFDocument;

/** Text at a fixed position, never wrapped, so one printed line stays one line. */
function put(
  doc: Doc,
  text: string,
  x: number,
  y: number,
  options: PDFKit.Mixins.TextOptions = {},
): void {
  doc.text(text, x, y, { lineBreak: false, ...options });
}

function right(doc: Doc, text: string, rightEdge: number, y: number): void {
  put(doc, text, rightEdge - doc.widthOfString(text), y);
}

function dueInDays(spec: InvoiceSpec): number {
  if (spec.dueDate === null) return 0;
  return Math.round((Date.parse(spec.dueDate) - Date.parse(spec.invoiceDate)) / 86_400_000);
}

function drawClassic(doc: Doc, spec: InvoiceSpec): void {
  const l = LABELS[spec.lang];
  const date = (iso: string) => formatDate(iso, spec.lang, spec.dateStyle);
  const money = (n: number) => formatMoney(n, spec.lang);

  doc.font("Helvetica-Bold").fontSize(16);
  put(doc, spec.vendor.name, 50, 50);
  doc.font("Helvetica").fontSize(9);
  spec.vendor.address.forEach((line, i) => {
    put(doc, line, 50, 72 + i * 12);
  });
  put(doc, l.taxNumbers, 50, 72 + spec.vendor.address.length * 12);

  doc.font("Helvetica-Bold").fontSize(20);
  right(doc, l.invoice, 562, 130);

  doc.font("Helvetica").fontSize(10);
  const meta = [
    `${l.number} ${spec.invoiceNumber}`,
    `${l.date} : ${date(spec.invoiceDate)}`,
    spec.dueDate === null ? null : `${l.dueDate} : ${date(spec.dueDate)}`,
    spec.poNumber === null ? null : `${l.po} : ${spec.poNumber}`,
  ].filter((line) => line !== null);
  meta.forEach((line, i) => {
    put(doc, line, 50, 170 + i * 14);
  });

  if (spec.client) {
    doc.font("Helvetica-Bold");
    put(doc, l.billTo, 330, 170);
    doc.font("Helvetica");
    [spec.client.name, ...spec.client.address].forEach((line, i) => {
      put(doc, line, 330, 184 + i * 14);
    });
  }

  let y = 260;
  doc.font("Helvetica-Bold");
  // Quantity first: printed right before a French price ("2 740,37 $"), it
  // would read as one number once the PDF is flattened to text.
  right(doc, l.quantity, 80, y);
  put(doc, l.description, 100, y);
  right(doc, l.unitPrice, 470, y);
  right(doc, l.amount, 562, y);
  doc
    .moveTo(50, y + 14)
    .lineTo(562, y + 14)
    .stroke();
  doc.font("Helvetica");
  for (const item of spec.items) {
    y += 20;
    right(doc, formatQuantity(item.quantity, spec.lang), 80, y);
    put(doc, item.description, 100, y);
    right(doc, money(item.unitPrice), 470, y);
    right(doc, money(item.amount), 562, y);
  }

  y += 36;
  const totals: [string, number][] = [
    [l.subtotal, spec.subtotal],
    [l.gst, spec.gst],
    [l.qst, spec.qst],
    [l.total, spec.total],
  ];
  totals.forEach(([label, value], i) => {
    if (i === totals.length - 1) doc.font("Helvetica-Bold");
    put(doc, label, 360, y);
    right(doc, money(value), 562, y);
    y += 16;
  });

  doc.font("Helvetica").fontSize(9);
  if (spec.dueDate !== null) put(doc, l.terms(dueInDays(spec)), 50, y + 30);
  put(doc, l.thanks, 50, y + 44);
}

const RECEIPT_WIDTH = 260;

function receiptHeight(spec: InvoiceSpec): number {
  return 260 + spec.items.length * 28;
}

function drawReceipt(doc: Doc, spec: InvoiceSpec): void {
  const l = LABELS[spec.lang];
  const money = (n: number) => formatMoney(n, spec.lang);
  const center = (text: string, y: number) => {
    put(doc, text, (RECEIPT_WIDTH - doc.widthOfString(text)) / 2, y);
  };
  const edge = RECEIPT_WIDTH - 16;

  doc.font("Courier-Bold").fontSize(11);
  center(spec.vendor.name, 20);
  doc.font("Courier").fontSize(8);
  spec.vendor.address.forEach((line, i) => {
    center(line, 36 + i * 11);
  });

  let y = 44 + spec.vendor.address.length * 11;
  doc.fontSize(9);
  center(l.receipt, y);
  y += 18;
  put(doc, `${l.receiptNumber} ${spec.invoiceNumber}`, 16, y);
  y += 12;
  put(doc, `${l.date}: ${formatDate(spec.invoiceDate, spec.lang, spec.dateStyle)}`, 16, y);
  y += 14;
  put(doc, "-".repeat(36), 16, y);

  for (const item of spec.items) {
    y += 14;
    put(doc, item.description, 16, y);
    y += 12;
    put(doc, `  ${formatQuantity(item.quantity, spec.lang)} x ${money(item.unitPrice)}`, 16, y);
    right(doc, money(item.amount), edge, y);
  }

  y += 14;
  put(doc, "-".repeat(36), 16, y);
  const totals: [string, number][] = [
    [l.subtotal, spec.subtotal],
    [l.gst, spec.gst],
    [l.qst, spec.qst],
  ];
  for (const [label, value] of totals) {
    y += 12;
    put(doc, label, 16, y);
    right(doc, money(value), edge, y);
  }
  y += 16;
  doc.font("Courier-Bold");
  put(doc, l.total.toUpperCase(), 16, y);
  right(doc, money(spec.total), edge, y);
  doc.font("Courier").fontSize(8);
  y += 24;
  center(l.taxNumbers.split(" · ")[0] ?? "", y);
  center(l.thanks, y + 12);
}

function drawTwoColumn(doc: Doc, spec: InvoiceSpec): void {
  const l = LABELS[spec.lang];
  const date = (iso: string) => formatDate(iso, spec.lang, spec.dateStyle);
  const money = (n: number) => formatMoney(n, spec.lang);

  // Left column: who.
  doc.font("Helvetica-Bold").fontSize(14);
  put(doc, spec.vendor.name, 50, 50);
  doc.font("Helvetica").fontSize(9);
  spec.vendor.address.forEach((line, i) => {
    put(doc, line, 50, 70 + i * 12);
  });
  if (spec.client) {
    doc.font("Helvetica-Bold").fontSize(10);
    put(doc, l.billTo.toUpperCase(), 50, 130);
    doc.font("Helvetica");
    [spec.client.name, ...spec.client.address].forEach((line, i) => {
      put(doc, line, 50, 146 + i * 13);
    });
  }

  // Right column: what and when, with the amount due up front.
  doc.font("Helvetica-Bold").fontSize(18);
  put(doc, l.invoice, 340, 50);
  doc.font("Helvetica").fontSize(10);
  const meta: [string, string][] = [
    [l.number, spec.invoiceNumber],
    [l.date, date(spec.invoiceDate)],
  ];
  if (spec.dueDate !== null) meta.push([l.dueDate, date(spec.dueDate)]);
  if (spec.poNumber !== null) meta.push([l.po, spec.poNumber]);
  meta.forEach(([label, value], i) => {
    put(doc, label, 340, 80 + i * 14);
    right(doc, value, 562, 80 + i * 14);
  });
  doc.font("Helvetica-Bold").fontSize(12);
  const dueY = 90 + meta.length * 14;
  put(doc, l.amountDue, 340, dueY);
  right(doc, money(spec.total), 562, dueY);

  // Items: description, then "qty × unit price" and the amount on the same row.
  let y = 230;
  doc.font("Helvetica").fontSize(10);
  doc
    .moveTo(50, y - 6)
    .lineTo(562, y - 6)
    .stroke();
  for (const item of spec.items) {
    put(doc, item.description, 50, y);
    put(doc, `${formatQuantity(item.quantity, spec.lang)} × ${money(item.unitPrice)}`, 330, y);
    right(doc, money(item.amount), 562, y);
    y += 18;
  }
  doc.moveTo(50, y).lineTo(562, y).stroke();

  y += 14;
  const totals: [string, number][] = [
    [l.subtotal, spec.subtotal],
    [l.gst, spec.gst],
    [l.qst, spec.qst],
    [l.total, spec.total],
  ];
  for (const [label, value] of totals) {
    put(doc, label, 340, y);
    right(doc, money(value), 562, y);
    y += 15;
  }
  doc.fontSize(8);
  put(doc, l.taxNumbers, 50, y + 30);
  if (spec.dueDate !== null) put(doc, l.terms(dueInDays(spec)), 50, y + 42);
}

// pdfkit stamps the creation date into the file; a fixed one keeps it byte-identical.
const FIXED_CREATION_DATE = new Date("2026-12-01T00:00:00Z");

export function renderInvoicePdf(spec: InvoiceSpec): Promise<Buffer> {
  const size: [number, number] =
    spec.layout === "receipt" ? [RECEIPT_WIDTH, receiptHeight(spec)] : [612, 792];
  const doc = new PDFDocument({
    size,
    margin: 0,
    info: {
      Title: `${spec.vendor.name} ${spec.invoiceNumber}`,
      Author: spec.vendor.name,
      CreationDate: FIXED_CREATION_DATE,
      ModDate: FIXED_CREATION_DATE,
    },
  });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => {
      resolve(Buffer.concat(chunks));
    });
    doc.on("error", reject);
  });

  switch (spec.layout) {
    case "classic":
      drawClassic(doc, spec);
      break;
    case "receipt":
      drawReceipt(doc, spec);
      break;
    case "twoColumn":
      drawTwoColumn(doc, spec);
      break;
  }
  doc.end();
  return done;
}
