import assert from "node:assert/strict";
import test from "node:test";
import { estimateSavings } from "../src/lib/cost-engine.ts";

test("model switching, batching, and caching do not double-count savings", () => {
  const report = estimateSavings({
    currentModel: "gpt-5.4",
    comparisonModel: "gpt-5.4-mini",
    requests: 1_000_000,
    inputTokens: 2_000,
    outputTokens: 100,
    cachedPercent: 50,
    batchPercent: 50,
  });

  assert.equal(report.currentMonthly, 6500);
  assert.equal(report.modelSavings, 4550);
  assert.equal(report.batchSavings, 487.5);
  assert.equal(report.cacheSavings, 337.5);
  assert.equal(report.optimizedMonthly, 1125);
  assert.equal(report.monthlySavings, 5375);
  assert.equal(report.annualSavings, 64_500);
  assert.equal(report.modelSavings + report.batchSavings + report.cacheSavings, report.monthlySavings);
});
