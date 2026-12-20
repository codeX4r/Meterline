import test from "node:test";
import assert from "node:assert/strict";
import { parseUsageCsv, usageCsvSample } from "../src/lib/usage-csv.ts";

test("round-trips the Meterline sample and aggregates each model", () => {
  const result = parseUsageCsv(usageCsvSample, "sample.csv");
  assert.equal(result.workloads.length, 2);
  assert.deepEqual(result.workloads.map((workload) => [workload.modelId, workload.requests, workload.inputTokens, workload.outputTokens]), [
    ["gpt-5.4", 80_000, 900, 180],
    ["claude-sonnet-5-5", 36_000, 700, 240],
  ]);
});

test("detects and normalizes OpenAI usage rows", () => {
  const result = parseUsageCsv([
    "organization_id,project_id,model,start_time,end_time,num_model_requests,input_tokens,output_tokens",
    "org,project,gpt-5.4,2026-11-01,2026-11-30,120000,108000000,21600000",
  ].join("\n"), "openai.csv");
  assert.equal(result.providerLabel, "OpenAI");
  const { provider, modelId, requests, inputTokens, outputTokens, estimatedMonthly, periodStart, periodEnd } = result.workloads[0];
  assert.deepEqual({ provider, modelId, requests, inputTokens, outputTokens, estimatedMonthly, periodStart, periodEnd }, {
    provider: "openai", modelId: "gpt-5.4", requests: 120_000, inputTokens: 900, outputTokens: 180,
    estimatedMonthly: false, periodStart: "2026-11-01", periodEnd: "2026-11-30",
  });
});

test("infers a provider from an exact catalog model when the export omits provider", () => {
  const result = parseUsageCsv("model,date,requests,input_tokens,output_tokens\ngpt-5.4,2026-11-01,10,1000,200", "openai.csv");
  assert.equal(result.providerLabel, "OpenAI");
  assert.equal(result.workloads[0].modelId, "gpt-5.4");
});

test("detects Anthropic cache columns without fabricating cache share", () => {
  const result = parseUsageCsv([
    "workspace_id,model,date,requests,input_tokens,output_tokens,cache_creation_input_tokens,cache_read_input_tokens",
    "workspace,claude-sonnet-5-5,2026-11-01,1000,700000,240000,100000,200000",
  ].join("\n"), "anthropic.csv");
  assert.equal(result.providerLabel, "Anthropic");
  assert.equal(result.workloads[0].requests, 30_438);
  assert.equal(result.workloads[0].inputTokens, 700);
  assert.equal(result.workloads[0].outputTokens, 240);
  assert.match(result.workloads[0].needsReview.join(" "), /partial reporting period/);
});

test("rejects unknown models and malformed numeric values", () => {
  assert.throws(() => parseUsageCsv("provider,model,date,requests,input_tokens,output_tokens\nopenai,not-a-model,2026-11-01,1,2,3"), /Unsupported OpenAI model/);
  assert.throws(() => parseUsageCsv("provider,model,date,requests,input_tokens,output_tokens\nopenai,gpt-5.4,2026-11-01,-1,2,3"), /Requests must be/);
  const missingValue = parseUsageCsv("provider,model,date,requests,input_tokens,output_tokens\nopenai,gpt-5.4,2026-11-01,1,2");
  assert.equal(missingValue.workloads[0].outputTokens, null);
  assert.match(missingValue.workloads[0].needsReview.join(" "), /Token or request totals/);
});

test("supports quoted commas and rejects duplicate headers", () => {
  const result = parseUsageCsv('provider,model,date,requests,input_tokens,output_tokens\n"openai","gpt-5.4","2026-11-01",1,"2,000",300');
  assert.equal(result.workloads[0].inputTokens, 2_000);
  assert.throws(() => parseUsageCsv("provider,model,model,date,requests,input_tokens,output_tokens\nopenai,gpt-5.4,gpt-5.4,2026-11-01,1,2,3"), /unique/);
  assert.throws(() => parseUsageCsv("provider,model,date,requests,input_tokens,output_tokens\nopenai,gpt-5.4,2026-11-01,1,2,3\nopenai,gpt-5.4,2026-11-01,1,2,3"), /duplicate usage records/);
});
