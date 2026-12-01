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

// Field names are in English; French "bons de commande" map to the same fields.
const schema = z.object({
  poNumber: z.string().nullable().meta({ label: "PO number" }),
  orderDate: z.iso.date().nullable(),
  deliveryDate: z.iso.date().nullable().meta({ warnIfMissing: true }),
  buyerName: z.string().nullable(),
  supplierName: z.string().nullable(),
  currency: z.string().nullable(),
  lineItems: z.array(lineItem),
  subtotal: z.number().nullable(),
  gst: z.number().nullable().meta({ label: "GST" }),
  qst: z.number().nullable().meta({ label: "QST" }),
  total: z.number().nullable(),
});

type PurchaseOrder = z.infer<typeof schema>;

const deliveryDateNotBeforeOrderDate: Rule<PurchaseOrder> = {
  id: "deliveryDateNotBeforeOrderDate",
  severity: "warning",
  describe: () => "Delivery date is on or after the order date",
  check: ({ orderDate, deliveryDate }) => {
    if (!orderDate || !deliveryDate) return { pass: true, detail: "skipped: a date is missing" };
    return deliveryDate >= orderDate
      ? { pass: true, detail: `delivery date ${deliveryDate} is on or after ${orderDate}` }
      : { pass: false, detail: `delivery date ${deliveryDate} is before order date ${orderDate}` };
  },
};

const rules: Rule<PurchaseOrder>[] = [
  required("poNumber"),
  required("orderDate"),
  required("buyerName"),
  required("supplierName"),
  required("subtotal"),
  required("total"),
  sumEquals("subtotal", (d) => d.lineItems.map((item) => item.amount), "the line item amounts"),
  sumEquals("total", (d) => [d.subtotal, d.gst ?? 0, d.qst ?? 0], "subtotal + GST + QST"),
  taxRate("gst", "subtotal", GST_RATE),
  taxRate("qst", "subtotal", QST_RATE),
  lineItemAmounts((d) => d.lineItems),
  validDate("orderDate"),
  deliveryDateNotBeforeOrderDate,
];

export const purchaseOrder = defineUseCase({
  name: "purchase-order",
  schema,
  autoApproveAbove: 0.9,
  rules,
});
