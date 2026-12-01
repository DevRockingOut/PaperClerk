import {
  defineUseCase,
  lineItemAmounts,
  required,
  sumEquals,
  taxRate,
  validDate,
  z,
  type Rule,
} from "@paperclerk/core";

// Quebec rates. QST is charged on the subtotal, not on subtotal + GST.
const GST_RATE = 0.05;
const QST_RATE = 0.09975;

const lineItem = z.object({
  description: z.string().nullable(),
  quantity: z.number().nullable(),
  unitPrice: z.number().nullable(),
  amount: z.number().nullable(),
});

const schema = z.object({
  invoiceNumber: z.string().nullable(),
  invoiceDate: z.iso.date().nullable(),
  dueDate: z.iso.date().nullable(),
  vendorName: z.string().nullable(),
  clientName: z.string().nullable(),
  poNumber: z.string().nullable().meta({ warnIfMissing: true, label: "PO number" }),
  currency: z.string().nullable(),
  lineItems: z.array(lineItem),
  subtotal: z.number().nullable(),
  gst: z.number().nullable().meta({ label: "GST" }),
  qst: z.number().nullable().meta({ label: "QST" }),
  total: z.number().nullable(),
});

type Invoice = z.infer<typeof schema>;

const dueDateNotBeforeInvoiceDate: Rule<Invoice> = {
  id: "dueDateNotBeforeInvoiceDate",
  severity: "warning",
  describe: () => "Due date is on or after the invoice date",
  check: ({ invoiceDate, dueDate }) => {
    if (!invoiceDate || !dueDate) return { pass: true, detail: "skipped: a date is missing" };
    return dueDate >= invoiceDate
      ? { pass: true, detail: `due date ${dueDate} is on or after ${invoiceDate}` }
      : { pass: false, detail: `due date ${dueDate} is before invoice date ${invoiceDate}` };
  },
};

const rules: Rule<Invoice>[] = [
  required("invoiceNumber"),
  required("invoiceDate"),
  required("vendorName"),
  required("subtotal"),
  required("total"),
  sumEquals("subtotal", (d) => d.lineItems.map((item) => item.amount), "the line item amounts"),
  sumEquals("total", (d) => [d.subtotal, d.gst ?? 0, d.qst ?? 0], "subtotal + GST + QST"),
  taxRate("gst", "subtotal", GST_RATE),
  taxRate("qst", "subtotal", QST_RATE),
  lineItemAmounts((d) => d.lineItems),
  validDate("invoiceDate"),
  dueDateNotBeforeInvoiceDate,
];

export const invoice = defineUseCase({
  name: "invoice",
  schema,
  autoApproveAbove: 0.9,
  rules,
});
