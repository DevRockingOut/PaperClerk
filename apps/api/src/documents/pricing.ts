import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Provider } from "@nestjs/common";
import { pricingSchema, type Pricing } from "@paperclerk/core";
import { ROOT } from "../config";

export const PRICING = Symbol("PRICING");

export const pricingProvider: Provider<Pricing> = {
  provide: PRICING,
  useFactory: async () =>
    pricingSchema.parse(JSON.parse(await readFile(join(ROOT, "config/pricing.json"), "utf8"))),
};
