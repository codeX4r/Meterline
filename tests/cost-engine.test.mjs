import assert from "node:assert/strict";
import test from "node:test";
import { estimateReport, estimateSavings } from "../src/lib/cost-engine.ts";
import { models } from "../src/lib/model-registry.ts";

// Official source checked 2026-12-19: https://api-docs.deepseek.com/quick_start/pricing
// Only Pro and Flash are distinct current models; legacy Flash IDs are aliases.
test("DeepSeek catalog matches the two published IDs and peak USD prices per million tokens", () => {
  const entries = Object.entries(models).filter(([, model]) => model.provider === "deepseek");
  assert.deepEqual(entries.map(([id]) => id).sort(), ["deepseek-flash", "deepseek-v4-pro"]);
  for (const [id, input, output, cacheRead, size] of [
    ["deepseek-flash", 0.3, 1.2, 0.006, "small"],
    ["deepseek-v4-pro", 1.32, 3.96, 0.044, "flagship"],
  ]) {
    const model = models[id];
    assert.equal(model.size, size);
    assert.equal(model.input, input);
    assert.equal(model.output, output);
    assert.equal(model.context, 1_000_000);
    assert.equal(model.maxOutput, 384_000);
    assert.equal(model.cache.status, "priced");
    assert.equal(model.cache.read, cacheRead);
    assert.equal(model.cache.write, input);
    assert.equal(model.batch.status, "unknown");
    assert.equal(model.pricingSource, "https://api-docs.deepseek.com/quick_start/pricing/");
  }
});

const workload = {
  currentModel: "gpt-5.4",
  comparisonMode: "specific-model",
  comparisonModelId: "gpt-5.4-mini",
  requests: 1_000_000,
  inputTokens: 2_000,
  outputTokens: 100,
  task: "code",
  quality: "balanced",
  prefixPercent: 64,
  cacheHitPercent: 78.125,
  batchPercent: 50,
  routingPercent: 0,
  committed: false,
};

const deepseek = {
  ...workload,
  currentModel: "deepseek-flash",
  comparisonMode: "auto",
  requests: 100_000,
  inputTokens: 1_000,
  task: "chat",
  prefixPercent: 0,
  cacheHitPercent: 0,
  batchPercent: 100,
};

test("model switching, batching, and caching do not double-count savings", () => {
  const report = estimateSavings(workload);
  assert.equal(report.currentMonthly, 6500);
  assert.equal(report.modelSavings, 4550);
  assert.equal(report.batchSavings, 487.5);
  assert.equal(report.cacheSavings, 337.5);
  assert.equal(report.optimizedMonthly, 1125);
  assert.equal(report.monthlySavings, 5375);
  assert.equal(report.annualSavings, 64_500);
  assert.equal(report.modelSavings + report.batchSavings + report.cacheSavings, report.monthlySavings);
});

test("repeated-prefix tokens alone do not earn cache savings", () => {
  const report = estimateSavings({
    ...workload,
    comparisonMode: "keep-current",
    inputTokens: 2_048,
    prefixPercent: 50,
    cacheHitPercent: 0,
    batchPercent: 0,
  });
  assert.equal(report.cacheSavings, 0);
});

test("routing replaces net online cost before the commitment is applied", () => {
  const report = estimateSavings({ ...workload, task: "extraction", quality: "economy", routingPercent: 20, committed: true });
  assert.equal(report.batchSavings, 487.5);
  assert.equal(report.cacheSavings, 337.5);
  assert.equal(report.routingModel?.label, "Claude Haiku 5.5");
  assert.equal(report.routingSavings, 102.5);
  assert.equal(report.committedSavings, 204.5);
  assert.equal(report.optimizedMonthly, 818);
  assert.equal(report.currentMonthly - report.optimizedMonthly,
    report.modelSavings + report.batchSavings + report.cacheSavings + report.routingSavings + report.committedSavings);
});

test("unverified batch billing keeps DeepSeek requests online at the peak rate", () => {
  const report = estimateSavings(deepseek);
  assert.equal(report.currentMonthly, 42);
  assert.equal(report.optimizedMonthly, 42);
  assert.equal(report.batchSavings, 0);
  assert.ok(report.notices.some((notice) => notice.startsWith("Batch skipped")));
});

test("no eligible savings means zero and no automatic recommendation", () => {
  const report = estimateSavings({ ...workload, task: "chat", comparisonMode: "auto", prefixPercent: 0, cacheHitPercent: 0, batchPercent: 0 });
  assert.equal(report.comparisonModel, report.currentModel);
  assert.equal(report.monthlySavings, 0);
  assert.equal(report.annualSavings, 0);
  assert.deepEqual(report.candidates, []);
  assert.ok(report.notices.some((notice) => notice.startsWith("No automatic switch")));
});

for (const [name, changes, expected] of [
  ["three", { currentModel: "gpt-6.3-astra", task: "code", quality: "economy" }, ["gpt-5.4-mini", "gpt-6.2-sol", "gpt-5.4"]],
  ["two", { task: "extraction", quality: "economy" }, ["claude-haiku-5-5", "gpt-6-luna"]],
  ["one", { task: "agentic", quality: "economy" }, ["gpt-5.4-mini"]],
  ["zero", { task: "chat", quality: "economy" }, []],
]) {
  test(`keeps ${name} ranked, cheaper, evidence-backed alternatives`, () => {
    const result = estimateSavings({ ...workload, comparisonMode: "auto", prefixPercent: 0, cacheHitPercent: 0, batchPercent: 0, ...changes });
    assert.deepEqual(result.candidates.map(({ id }) => id), expected);
    assert.equal(result.candidates[0]?.model, result.comparisonModel === result.currentModel ? undefined : result.comparisonModel);
    for (const candidate of result.candidates) {
      assert.ok(candidate.monthly < result.currentMonthly);
      assert.ok(candidate.evidence.tradeoff);
      assert.ok(candidate.evidence.source.startsWith("https://"));
    }
  });
}

test("totals add workloads before annualizing and rounding for display", () => {
  const report = estimateReport([workload, deepseek]);
  assert.equal(report.lines.length, 2);
  assert.equal(report.currentMonthly, 6542);
  assert.equal(report.optimizedMonthly, 1167);
  assert.equal(report.monthlySavings, 5375);
  assert.equal(report.currentAnnual, 78_504);
  assert.equal(report.optimizedAnnual, 14_004);
  assert.equal(report.annualSavings, 64_500);
});

test("metered cache writes can outweigh modest read savings", () => {
  const report = estimateSavings({
    ...workload, currentModel: "claude-sonnet-5-5", comparisonMode: "keep-current",
    prefixPercent: 50, cacheHitPercent: 10, batchPercent: 0,
  });
  assert.equal(report.cacheSavings, 0);
  assert.ok(report.notices.some((notice) => notice.includes("writes offset")));
});

test("model comparisons reject token counts outside the candidate context", () => {
  assert.throws(() => estimateSavings({
    ...workload, comparisonModelId: "qwen/qwen3.8-27b", outputTokens: 16_385,
  }), /output limit/);
});

test("missing comparison preference defaults to the ranked evidence-backed search", () => {
  const legacy = { ...workload };
  delete legacy.comparisonMode;
  const result = estimateSavings(legacy);
  assert.equal(result.comparisonMode, "auto");
  assert.equal(result.comparisonModel, models["gpt-5.4-mini"]);
  assert.ok(result.candidates.length > 0);
  assert.equal(result.selectedEvidence?.quality, "balanced");
});

test("keeping the current model retains model price while applying eligible levers", () => {
  const result = estimateSavings({ ...workload, comparisonMode: "keep-current", task: "extraction", quality: "economy", routingPercent: 20, committed: true });
  assert.equal(result.comparisonModel, result.currentModel);
  assert.equal(result.modelSavings, 0);
  assert.deepEqual(result.candidates, []);
  assert.ok(result.batchSavings > 0);
  assert.ok(result.cacheSavings > 0);
  assert.ok(result.routingSavings > 0);
  assert.ok(result.committedSavings > 0);
});

test("keep-current marks unsupported batch pricing unavailable", () => {
  const result = estimateSavings({ ...deepseek, comparisonMode: "keep-current" });
  assert.equal(result.modelSavings, 0);
  assert.equal(result.batchSavings, 0);
  assert.ok(result.notices.some((notice) => notice.startsWith("Batch skipped")));
});

test("manual comparison keeps the exact selected target and warns on insufficient quality", () => {
  const result = estimateSavings({ ...workload, task: "agentic", quality: "balanced" });
  assert.equal(result.comparisonMode, "specific-model");
  assert.equal(result.comparisonModel, models["gpt-5.4-mini"]);
  assert.equal(result.selectedEvidence?.quality, "economy");
  assert.deepEqual(result.candidates, []);
  assert.ok(result.notices.includes("This model may not meet your selected quality requirement for this task."));
});

test("manual comparison rejects the current model and missing targets", () => {
  assert.throws(() => estimateSavings({ ...workload, comparisonModelId: "gpt-5.4" }), /different model/);
  assert.throws(() => estimateSavings({ ...workload, comparisonModelId: undefined }), /Choose a comparison model/);
});

test("manual comparison reports additional model cost and missing task evidence honestly", () => {
  const expensive = estimateSavings({ ...workload, comparisonModelId: "gpt-6.3-astra" });
  assert.equal(expensive.comparisonModel, models["gpt-6.3-astra"]);
  assert.ok(expensive.modelSavings < 0);
  assert.equal(expensive.primaryMonthly, 20_000);

  const unverified = estimateSavings({ ...workload, comparisonModelId: "deepseek-flash" });
  assert.equal(unverified.selectedEvidence, undefined);
  assert.ok(unverified.notices.some((notice) => notice.includes("no catalog quality evidence")));
});

test("stored manual target is ignored after switching to another mode", () => {
  const switched = { ...workload, comparisonMode: "keep-current" };
  assert.equal(estimateSavings(switched).modelSavings, 0);
  assert.equal(estimateSavings({ ...switched, comparisonMode: "specific-model" }).comparisonModel, models["gpt-5.4-mini"]);
});
