import { z } from "zod";
import { catalogChecked, modelIds, models, type Model, type ModelCatalog, type ModelId } from "./model-registry.ts";

const rate = z.number().positive().finite();
const modelPriceSchema = z.object({
  input: rate,
  output: rate,
  cacheRead: rate.optional(),
  cacheWrite: rate.optional(),
  batchInput: rate.optional(),
  batchOutput: rate.optional(),
}).strict();
export type ModelPrice = z.infer<typeof modelPriceSchema>;
export type Prices = Record<ModelId, ModelPrice>;
export type ActivePricing = { version: number; checkedAt: string; prices: Prices };

function priceEntries(model: Model): ModelPrice {
  return {
    input: model.input,
    output: model.output,
    ...(model.cache.status === "priced" ? { cacheRead: model.cache.read, cacheWrite: model.cache.write } : {}),
    ...(model.batch.status === "priced" ? { batchInput: model.batch.input, batchOutput: model.batch.output } : {}),
  };
}

export const baselinePricing: ActivePricing = {
  version: 0,
  checkedAt: catalogChecked,
  prices: Object.fromEntries(modelIds.map((id) => [id, priceEntries(models[id])])) as Prices,
};

export function verifiedPrice(id: ModelId, value: unknown): ModelPrice {
  const price = modelPriceSchema.parse(value);
  const expected = Object.keys(baselinePricing.prices[id]);
  if (Object.keys(price).length !== expected.length || expected.some((key) => price[key as keyof ModelPrice] === undefined)) {
    throw new Error("Incomplete modeled token rates.");
  }
  return price;
}

export function allPrices(value: unknown): Prices {
  const parsed = z.record(z.string(), z.unknown()).parse(value);
  return Object.fromEntries(modelIds.map((id) => [id, verifiedPrice(id, parsed[id])])) as Prices;
}

export function pricedCatalog(prices?: Prices): ModelCatalog {
  if (!prices) return models;
  return Object.fromEntries(modelIds.map((id) => {
    const model = models[id];
    const price = prices[id];
    const cache = model.cache.status === "priced"
      ? { ...model.cache, read: price.cacheRead!, write: price.cacheWrite! }
      : model.cache;
    const batch = model.batch.status === "priced"
      ? { ...model.batch, input: price.batchInput!, output: price.batchOutput! }
      : model.batch;
    return [id, { ...model, input: price.input, output: price.output, cache, batch }];
  })) as ModelCatalog;
}

export function priceChanges(previous: Prices, next: Prices) {
  return Object.fromEntries(modelIds.flatMap((id) =>
    (Object.keys(previous[id]) as (keyof ModelPrice)[]).flatMap((field) =>
      previous[id][field] === next[id][field] ? [] : [[`${id}:${field}`, {
        previous: previous[id][field],
        next: next[id][field],
      }]],
    ),
  ));
}
