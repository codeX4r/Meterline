import { z } from "zod";

export const absoluteThresholds = [25, 50, 100, 250, 500] as const;
export const percentageThresholds = [5, 10, 20, 30, 50] as const;
export const defaultPriceAlert = {
  enabled: true,
  type: "absolute",
  threshold: 50,
  notifyOnRecommendationChange: true,
} as const;

export const priceAlertPreferenceSchema = z.discriminatedUnion("type", [
  z.strictObject({
    enabled: z.literal(true),
    type: z.literal("absolute"),
    threshold: z.literal(absoluteThresholds),
    notifyOnRecommendationChange: z.boolean().default(true),
  }),
  z.strictObject({
    enabled: z.literal(true),
    type: z.literal("percentage"),
    threshold: z.literal(percentageThresholds),
    notifyOnRecommendationChange: z.boolean().default(true),
  }),
]);
export type PriceAlertPreference = z.infer<typeof priceAlertPreferenceSchema>;
