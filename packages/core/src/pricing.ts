import { z } from "zod";
import type { TokenUsage } from "./llm/provider";

/** The shape of `config/pricing.json`. Prices are USD per million tokens. */
export const pricingSchema = z.object({
  source: z.string(),
  checkedOn: z.iso.date(),
  models: z.record(
    z.string(),
    z.object({ inputPerMTok: z.number().nonnegative(), outputPerMTok: z.number().nonnegative() }),
  ),
});

export type Pricing = z.infer<typeof pricingSchema>;

export function costUsd(usage: TokenUsage, model: string, pricing: Pricing): number {
  // No tokens means nothing to bill (FakeProvider), even without a price entry.
  if (usage.inputTokens === 0 && usage.outputTokens === 0) return 0;
  const price = pricing.models[model];
  if (!price) {
    throw new Error(`No price for model "${model}" in config/pricing.json`);
  }
  return (
    (usage.inputTokens * price.inputPerMTok + usage.outputTokens * price.outputPerMTok) / 1_000_000
  );
}
