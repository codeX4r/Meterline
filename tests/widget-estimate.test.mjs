import assert from "node:assert/strict";
import test from "node:test";
import { estimateWidget, widgetInputSchema } from "../src/lib/widget-estimate.ts";

test("widget calculates a local savings opportunity and a defensible lower-cost candidate", () => {
  const input = widgetInputSchema.parse({ currentModel: "gpt-6.3-astra", requests: 100_000, inputTokens: 1_000, outputTokens: 500, task: "code" });
  const result = estimateWidget(input);
  assert.equal(result.currentMonthly, 2_800);
  assert.equal(result.alternative?.label, "GPT-5.4 mini");
  assert.equal(result.potentialSavings, 2_500);
  assert.equal(result.providerAlternatives.length, 6);
});

test("widget rejects unknown models and invalid numeric values", () => {
  assert.equal(widgetInputSchema.safeParse({ currentModel: "unknown", requests: 1, inputTokens: 1, outputTokens: 1, task: "code" }).success, false);
  assert.equal(widgetInputSchema.safeParse({ currentModel: "gpt-6-luna", requests: 0, inputTokens: 1, outputTokens: 1, task: "code" }).success, false);
  assert.equal(widgetInputSchema.safeParse({ currentModel: "gpt-6-luna", requests: 1, inputTokens: Number.NaN, outputTokens: 1, task: "code" }).success, false);
});

test("widget stays conservative when no evidence-backed candidate fits", () => {
  const input = widgetInputSchema.parse({ currentModel: "gpt-6-luna", requests: 100_000, inputTokens: 1_000, outputTokens: 500, task: "chat" });
  const result = estimateWidget(input);
  assert.equal(result.alternative, null);
  assert.equal(result.potentialSavings, 0);
});
