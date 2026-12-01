// Made-up invoices for the eval set. Everything comes from a seeded random
// generator, so every run produces exactly the same documents.

export type Lang = "fr" | "en";
export type Layout = "classic" | "receipt" | "twoColumn";

export interface Party {
  name: string;
  address: string[];
}

export interface LineItem {
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface InvoiceSpec {
  id: string;
  layout: Layout;
  lang: Lang;
  vendor: Party;
  /** Null on receipts: they name no customer. */
  client: Party | null;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  poNumber: string | null;
  items: LineItem[];
  subtotal: number;
  gst: number;
  qst: number;
  /** As printed, so it is wrong when `wrongTotal` is set. */
  total: number;
  wrongTotal: boolean;
  /** How dates are written on this document. */
  dateStyle: number;
}

// Quebec rates, as in usecases/invoice.ts.
const GST_RATE = 0.05;
const QST_RATE = 0.09975;

export const LAYOUTS: readonly Layout[] = ["classic", "receipt", "twoColumn"];

/** Mulberry32: tiny, fast, and good enough for test data. */
export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const round2 = (n: number): number => Math.round(n * 100) / 100;

const VENDORS: Record<Lang, Party[]> = {
  fr: [
    {
      name: "Bureautique Laval inc.",
      address: ["1450, boul. Saint-Martin O.", "Laval (QC) H7S 1M9"],
    },
    { name: "Imprimerie du Plateau", address: ["322, rue Rachel E.", "Montréal (QC) H2W 1E5"] },
    { name: "Quincaillerie Saint-Roch", address: ["88, rue du Pont", "Québec (QC) G1K 6M6"] },
    { name: "Électro Beauce ltée", address: ["605, 2e Avenue", "Saint-Georges (QC) G5Y 1K3"] },
    { name: "Café Ondine", address: ["17, rue Wellington N.", "Sherbrooke (QC) J1H 5A9"] },
  ],
  en: [
    { name: "Northbridge Supply Co.", address: ["2200 Sherbrooke St. W.", "Montreal, QC H3H 1G3"] },
    { name: "Maple Lane Printing", address: ["41 Lakeshore Rd.", "Pointe-Claire, QC H9S 4H4"] },
    {
      name: "Harbourview IT Services",
      address: ["900 Wellington St., Suite 310", "Montreal, QC H3C 1T6"],
    },
    { name: "Gatineau Hill Catering Ltd.", address: ["75 Laurier St.", "Gatineau, QC J8X 3V8"] },
    { name: "Eastern Townships Hardware", address: ["12 Main St.", "Knowlton, QC J0E 1V0"] },
  ],
};

const CLIENTS: Record<Lang, Party[]> = {
  fr: [
    { name: "Atelier Brossard", address: ["3100, boul. Taschereau", "Brossard (QC) J4V 2H5"] },
    {
      name: "Clinique vétérinaire des Cèdres",
      address: ["54, chemin des Cèdres", "Granby (QC) J2G 8C7"],
    },
    { name: "Studio Mile-End", address: ["5455, av. de Gaspé", "Montréal (QC) H2T 3B3"] },
    {
      name: "Groupe Verdun Construction",
      address: ["4200, rue Wellington", "Verdun (QC) H4G 1V6"],
    },
  ],
  en: [
    {
      name: "Westmount Dental Clinic",
      address: ["4150 Sainte-Catherine St. W.", "Westmount, QC H3Z 1P4"],
    },
    {
      name: "Pine Hill Architects",
      address: ["1 Place Ville Marie, Floor 20", "Montreal, QC H3B 2B6"],
    },
    { name: "Glenwood Bakery", address: ["310 Victoria Ave.", "Saint-Lambert, QC J4P 2J1"] },
    { name: "Old Port Logistics", address: ["333 de la Commune St. W.", "Montreal, QC H2Y 2E2"] },
  ],
};

interface CatalogItem {
  description: string;
  min: number;
  max: number;
  /** Billed by the hour, so quantities can be halves. */
  hourly?: boolean;
}

const CATALOG: Record<Lang, CatalogItem[]> = {
  fr: [
    { description: "Papier A4 (boîte de 5000)", min: 35, max: 60 },
    { description: "Cartouche d'encre noire", min: 60, max: 120 },
    { description: "Chaise ergonomique", min: 250, max: 900 },
    { description: "Agrafeuse robuste", min: 15, max: 40 },
    { description: "Câble HDMI 2 m", min: 10, max: 30 },
    { description: "Soutien technique (heures)", min: 75, max: 140, hourly: true },
    { description: "Entretien des bureaux", min: 150, max: 400 },
    { description: "Frais de livraison", min: 15, max: 60 },
    { description: "Écran 27 pouces", min: 220, max: 480 },
    { description: "Licence logicielle annuelle", min: 99, max: 600 },
    { description: "Café en grains 1 kg", min: 18, max: 35 },
    { description: "Classeurs à anneaux", min: 4, max: 12 },
  ],
  en: [
    { description: "Copy paper, letter (case)", min: 35, max: 60 },
    { description: "Black toner cartridge", min: 60, max: 120 },
    { description: "Standing desk", min: 300, max: 950 },
    { description: "Heavy-duty stapler", min: 15, max: 40 },
    { description: "USB-C docking station", min: 90, max: 260 },
    { description: "On-site support (hours)", min: 75, max: 140, hourly: true },
    { description: "Network cabling", min: 150, max: 400 },
    { description: "Delivery fee", min: 15, max: 60 },
    { description: "27-inch monitor", min: 220, max: 480 },
    { description: "Annual software licence", min: 99, max: 600 },
    { description: "Catering, lunch for 12", min: 180, max: 420 },
    { description: "Ring binders", min: 4, max: 12 },
  ],
};

function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export interface GenerateOptions {
  count: number;
  seed: number;
  /**
   * Invoice dates fall in the 100 days from here. Fixed (not "today") so the
   * files never change; the `validDate` rule warns once they are a year old.
   */
  firstDate: string;
  /** Ids printed with a wrong total. */
  wrongTotals: ReadonlySet<string>;
  /** Ids that must have a PO number (a deliberate error drops it). */
  needPoNumber: ReadonlySet<string>;
}

export function generateInvoices(options: GenerateOptions): InvoiceSpec[] {
  const random = seededRandom(options.seed);
  const int = (min: number, max: number): number => min + Math.floor(random() * (max - min + 1));
  const pick = <T>(items: readonly T[]): T => items[int(0, items.length - 1)] as T;

  return Array.from({ length: options.count }, (_, index): InvoiceSpec => {
    const id = String(index + 1).padStart(3, "0");
    const layout = LAYOUTS[index % LAYOUTS.length] ?? "classic";
    const lang: Lang = index % 2 === 0 ? "fr" : "en";
    const isReceipt = layout === "receipt";

    // Without replacement: a description appears at most once per invoice.
    const catalog = [...CATALOG[lang]];
    const items = Array.from({ length: int(1, 6) }, (): LineItem => {
      const [chosen] = catalog.splice(int(0, catalog.length - 1), 1);
      const item = chosen ?? { description: "Item", min: 1, max: 2 };
      const quantity = item.hourly ? int(2, 16) / 2 : int(1, 12);
      const unitPrice = round2(item.min + random() * (item.max - item.min));
      return {
        description: item.description,
        quantity,
        unitPrice,
        amount: round2(quantity * unitPrice),
      };
    });

    const subtotal = round2(items.reduce((sum, item) => sum + item.amount, 0));
    const gst = round2(subtotal * GST_RATE);
    const qst = round2(subtotal * QST_RATE);
    const wrongTotal = options.wrongTotals.has(id);
    // A typo-style error: one digit off in the hundreds.
    const total = round2(subtotal + gst + qst + (wrongTotal ? 100 : 0));

    const invoiceDate = addDays(options.firstDate, int(0, 99));
    const hasPo = options.needPoNumber.has(id) || (!isReceipt && random() < 0.75);
    const prefix = lang === "fr" ? "BC" : "PO";

    return {
      id,
      layout,
      lang,
      vendor: pick(VENDORS[lang]),
      client: isReceipt ? null : pick(CLIENTS[lang]),
      invoiceNumber: isReceipt
        ? String(int(1000, 99999)).padStart(6, "0")
        : lang === "fr"
          ? `F-2026-${String(int(100, 999))}`
          : `INV-${String(int(10000, 99999))}`,
      invoiceDate,
      dueDate: isReceipt ? null : addDays(invoiceDate, pick([15, 30, 30, 45])),
      poNumber: hasPo ? `${prefix}-${String(int(1000, 9999))}` : null,
      items,
      subtotal,
      gst,
      qst,
      total,
      wrongTotal,
      dateStyle: int(0, 3),
    };
  });
}
