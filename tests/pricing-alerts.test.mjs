import assert from "node:assert/strict";
import test from "node:test";
import { GET as cron } from "../src/app/api/cron/pricing/route.ts";
import { estimateReport } from "../src/lib/cost-engine.ts";
import { sendPriceAlertEmail } from "../src/lib/email-service.ts";
import { modelIds, models } from "../src/lib/model-registry.ts";
import { checkOfficialPrices, parseProviderPricing, providerSources } from "../src/lib/official-pricing.ts";
import { priceAlertDetails, reportPriceDependencies } from "../src/lib/price-alert-logic.ts";
import { absoluteThresholds, defaultPriceAlert, percentageThresholds } from "../src/lib/price-alert-preference.ts";
import { leadFieldsSchema } from "../src/lib/report-schema.ts";
import { buildReportSnapshot } from "../src/lib/report-service.ts";
import { runPricingMonitor } from "../src/lib/pricing-monitor.ts";
import { baselinePricing, priceChanges, pricedCatalog } from "../src/lib/pricing.ts";

const day = "2026-12-21";
const id = "abc123def456ghi789jkl012";
const workload = {
  currentModel: "gpt-6.3-astra", comparisonMode: "specific-model", comparisonModelId: "gpt-6.2-sol",
  requests: 100_000, inputTokens: 1_000, outputTokens: 500, task: "code", quality: "balanced",
  prefixPercent: 0, cacheHitPercent: 0, batchPercent: 0, routingPercent: 0, committed: false,
};

const previous = buildReportSnapshot([workload], id, new Date(day), baselinePricing);
const withChanges = (model, change) => ({
  version: 1, checkedAt: day,
  prices: { ...baselinePricing.prices, [model]: { ...baselinePricing.prices[model], ...change } },
});
const newPricing = withChanges("gpt-6.3-astra", { input: 9 });

function deepSeek(price = "$1.32") {
  const tr = (...cells) => "<tr>" + cells.map((cell) => "<td>" + cell + "</td>").join("") + "</tr>";
  return "<table>" + tr("MODEL", "deepseek-v4-pro", "deepseek-flash") +
    tr("1M INPUT TOKENS (CACHE HIT)", "OFF-PEAK", "$0.022", "$0.003") + tr("PEAK", "$0.044", "$0.006") +
    tr("1M INPUT TOKENS (CACHE MISS)", "OFF-PEAK", "$0.66", "$0.15") + tr("PEAK", price, "$0.30") +
    tr("1M OUTPUT TOKENS", "OFF-PEAK", "$1.98", "$0.60") + tr("PEAK", "$3.96", "$1.20") + "</table>";
}

test("a provider check compares paid rates and does not alter prices on no change", () => {
  const deepseek = parseProviderPricing("deepseek", [deepSeek()], day);
  assert.deepEqual(priceChanges(baselinePricing.prices, { ...baselinePricing.prices, ...deepseek }), {});
  assert.equal(deepseek["deepseek-v4-pro"].input, 1.32);
});

test("only verified providers advance when fetches fail or pages are malformed", async () => {
  const seen = [];
  const result = await checkOfficialPrices(baselinePricing.prices, day, async (url) => {
    seen.push(url);
    if (url === providerSources("deepseek")[0]) return new Response(deepSeek("$1.41"));
    if (url === providerSources("openai")[0]) throw new Error("network");
    return new Response("<html>Provider layout changed</html>");
  });
  assert.equal(new Set(seen).size, seen.length);
  assert.deepEqual(priceChanges(baselinePricing.prices, result.prices), {
    "deepseek-v4-pro:input": { previous: 1.32, next: 1.41 },
    "deepseek-v4-pro:cacheWrite": { previous: 1.32, next: 1.41 },
  });
  assert.equal(result.checks.find(({ provider }) => provider === "deepseek").status, "verified");
  assert.equal(result.checks.find(({ provider }) => provider === "openai").status, "unavailable");
  assert.equal(result.checks.find(({ provider }) => provider === "google").status, "invalid");
});

test("provider validation rejects blank, malformed, zero, and ambiguous rates", () => {
  for (const rate of ["", "$0", "free", "$1.00 or $2.00"]) {
    assert.throws(() => parseProviderPricing("deepseek", [deepSeek(rate)], day));
  }
  assert.throws(() => parseProviderPricing("deepseek", [deepSeek() + deepSeek()], day));
});

test("OpenAI reads only standard short-context and batch entries", () => {
  const astro = (value) => Array.isArray(value) ? [1, value.map(astro)] : [0, value];
  const document = (tier, rows) => {
    const props = JSON.stringify({ tier: astro(tier), rows: astro(rows) }).replaceAll('"', "&quot;");
    return `<astro-island props="${props}"></astro-island>`;
  };
  const ids = modelIds.filter((model) => models[model].provider === "openai");
  const name = (model) => model === "gpt-5.4" ? "gpt-5.4 (<272K context length)" : model;
  const rows = (batch) => ids.map((model) => {
    const rates = baselinePricing.prices[model];
    const quote = model.startsWith("gpt-6") ? [rates.cacheWrite] : model === "gpt-5.4" ? ["-"] : [];
    return [name(model), batch ? rates.batchInput : rates.input, rates.cacheRead, ...quote, batch ? rates.batchOutput : rates.output];
  });
  const standard = rows(false);
  const batch = rows(true);
  const fast = rows(false);
  fast[0][1] = 999;
  const pricing = document("fast", fast) + document("standard", standard) + document("batch", batch);
  const normalized = parseProviderPricing("openai", [pricing], day);
  assert.deepEqual(priceChanges(baselinePricing.prices, { ...baselinePricing.prices, ...normalized }), {});
  assert.throws(() => parseProviderPricing("openai", [pricing + document("standard", standard)], day));
});

test("a published Gemini cache write rate takes effect on its official date", () => {
  const rows = (input, output, cache) => `<table><tr><th>Feature</th><th>Free Tier</th><th>Paid Tier, per 1M tokens in USD</th></tr>
    <tr><td>Input price</td><td>Free of charge</td><td>$${input}</td></tr>
    <tr><td>Output price (including thinking tokens)</td><td>Free of charge</td><td>$${output}</td></tr>
    <tr><td>Context caching price</td><td>Free of charge</td><td>$${cache}</td></tr></table>`;
  const html = modelIds.filter((model) => models[model].provider === "google").map((model) => {
    const rates = baselinePricing.prices[model];
    return `## Model {#${model}}\n\nStandard\n\n${rows(rates.input, rates.output, rates.cacheRead)}\n\nBatch\n\n${rows(rates.batchInput, rates.batchOutput, rates.cacheRead)}\n`;
  }).join("\n");
  const docs = [html, "> Starting January 12, 2027, cache writes on all Gemini 4 models cost 1.25x your service tier's base input rate."];
  assert.equal(parseProviderPricing("google", docs, "2027-01-11")["gemini-4-carbon"].cacheWrite, 4);
  assert.equal(parseProviderPricing("google", docs, "2027-01-12")["gemini-4-carbon"].cacheWrite, 5);
  assert.equal(parseProviderPricing("google", docs, "2027-01-12")["gemini-3.5-flash-lite"].cacheWrite, 0.3);
});

test("lead schema accepts only allowed preset numbers and explicit consent", () => {
  assert.deepEqual(absoluteThresholds, [25, 50, 100, 250, 500]);
  assert.deepEqual(percentageThresholds, [5, 10, 20, 30, 50]);
  const parse = (value) => leadFieldsSchema.safeParse({ email: "private@example.com", priceAlert: value });
  for (const [type, allowed, invalid] of [
    ["absolute", absoluteThresholds, [1, 75, 1000, -25, NaN, "50"]],
    ["percentage", percentageThresholds, [1, 7, 100, -10, NaN, "10"]],
  ]) {
    for (const threshold of allowed) assert.equal(parse({ enabled: true, type, threshold }).data.priceAlert.notifyOnRecommendationChange, true);
    for (const threshold of invalid) assert.equal(parse({ enabled: true, type, threshold }).success, false);
  }
  assert.equal(parse({ enabled: false }).success, true);
  assert.equal(parse({ enabled: false, threshold: 50 }).success, false);
  assert.equal(parse({ type: "absolute", threshold: 50 }).success, false);
});

test("dependencies cover eligible candidates and used levers, and omit unrelated prices", () => {
  const keys = reportPriceDependencies(previous);
  assert.ok(keys.includes("gpt-6.3-astra:input"));
  assert.ok(keys.includes("gpt-6.2-sol:output"));
  assert.ok(!keys.some((key) => key.startsWith("mistral-") || key.includes(":cache") || key.includes(":batch")));
  const automatic = buildReportSnapshot([{ ...workload, comparisonMode: "auto" }], id);
  assert.ok(reportPriceDependencies(automatic).includes("gpt-5.4-mini:input"));
  const batch = buildReportSnapshot([{ ...workload, batchPercent: 100 }], id);
  assert.ok(reportPriceDependencies(batch).includes("gpt-6.2-sol:batchInput"));
  const caching = buildReportSnapshot([{ ...workload, inputTokens: 3_000, prefixPercent: 50, cacheHitPercent: 50 }], id);
  assert.ok(reportPriceDependencies(caching).includes("gpt-6.2-sol:cacheWrite"));
});

test("refreshed reports reuse optimizer outputs and preserve the public ID", () => {
  const snapshot = buildReportSnapshot([workload], id, new Date(day), newPricing);
  const optimized = estimateReport([workload], pricedCatalog(newPricing.prices));
  assert.equal(snapshot.report.monthlySavings, optimized.monthlySavings);
  assert.equal(snapshot.report.monthlySavings - previous.report.monthlySavings, 100);
  assert.equal(snapshot.reportId, previous.reportId);
  assert.equal(snapshot.pricingVersion, newPricing.version);
  const decrease = buildReportSnapshot([workload], id, new Date(day), withChanges("gpt-6.2-sol", { input: 3 }));
  assert.equal(decrease.report.monthlySavings - previous.report.monthlySavings, -100);
  assert.ok(priceAlertDetails(previous, decrease, defaultPriceAlert));
});

test("standard price changes can switch the optimizer's automatic recommendation", () => {
  const auto = { ...workload, comparisonMode: "auto" };
  const original = buildReportSnapshot([auto], id, new Date(day), baselinePricing);
  const selected = original.report.lines[0].comparisonModel.id;
  const next = buildReportSnapshot([auto], id, new Date(day), withChanges(selected, { input: 200, output: 200 }));
  assert.notEqual(next.report.lines[0].comparisonModel.id, selected);
  assert.ok(priceAlertDetails(original, next, defaultPriceAlert).recommendations.length);
});

test("alerts compare both directions at the threshold and handle zero safely", () => {
  const savings = (snapshot, value) => ({ ...snapshot, report: { ...snapshot.report, monthlySavings: value } });
  const old = savings(previous, 500);
  for (const [value, triggered] of [[549.99, false], [550, true], [550.01, true], [450, true]]) {
    assert.equal(!!priceAlertDetails(old, savings(previous, value), defaultPriceAlert), triggered);
  }
  const percent = { ...defaultPriceAlert, type: "percentage", threshold: 10 };
  assert.equal(priceAlertDetails(old, savings(previous, 549.99), percent), null);
  assert.ok(priceAlertDetails(old, savings(previous, 550), percent));
  assert.equal(priceAlertDetails(savings(previous, 0), savings(previous, 200), percent), null);
  assert.equal(priceAlertDetails(savings(previous, -100), savings(previous, 200), percent), null);
  const different = buildReportSnapshot([{ ...workload, comparisonModelId: "gpt-5.4-mini" }], id);
  const improved = savings(different, 35);
  assert.ok(priceAlertDetails(savings(previous, 0), improved, percent));
  assert.equal(priceAlertDetails(savings(previous, 0), improved, { ...percent, notifyOnRecommendationChange: false }), null);
});

function monitorFixture() {
  let locked = false;
  let checked = false;
  let pending = null;
  let queries = 0;
  const unrelated = buildReportSnapshot([{ ...workload, currentModel: "deepseek-v4-pro", comparisonMode: "keep-current" }], "XYZ123def456ghi789jkl012", new Date(day), baselinePricing);
  const reports = [previous, unrelated];
  const events = [];
  return {
    reports,
    events,
    queryCount: () => queries,
    stores: {
      redis: {
        async lockPricing() {
          if (locked) return null;
          locked = true;
          return async () => { locked = false; };
        },
      },
      reports: {
        getActivePricing: async () => baselinePricing,
        hasPricingCheck: async () => checked,
        async acceptPricing(_startedAt, checkedAt, _checks, prices, changes) {
          checked = true;
          if (Object.keys(changes).length) pending = { pricing: { version: 1, checkedAt, prices }, changes };
        },
        pendingPricing: async () => pending,
        legacyReports: async () => [],
        async affectedReports(version, keys) {
          queries++;
          return reports.filter((s) => s.pricingVersion < version && reportPriceDependencies(s).some((key) => keys.includes(key)))
            .map((snapshot) => ({ snapshot, lead: { price_alert: defaultPriceAlert } }));
        },
        async refreshReport(snapshot, _version, details) {
          reports[reports.findIndex(({ reportId }) => reportId === snapshot.reportId)] = snapshot;
          if (details) events.push({
            report_id: snapshot.reportId, pricing_version: snapshot.pricingVersion, details, state: "pending",
            provider: null, first_attempt_at: null, meterline_report_leads: { email: "private@example.com" },
          });
          return true;
        },
        async markPricingProcessed() { pending = null; },
        pendingAlerts: async (startedAt) => events.filter((event) => ["pending", "sending"].includes(event.state) &&
          (!event.attempted_at || event.attempted_at < startedAt)),
        async updateAlert(row, update) { Object.assign(row, update); },
      },
    },
  };
}

test("no-change runs avoid reading report rows", async () => {
  const fixture = monitorFixture();
  const result = await runPricingMonitor(fixture.stores, null, async (prices) => ({ prices, checks: [] }));
  assert.equal(result.changesDetected, 0);
  assert.equal(fixture.queryCount(), 0);
});

test("one concurrent invocation can check and deliver, same-day replay does not send again", async () => {
  const old = {
    METERLINE_EMAIL_PROVIDER: process.env.METERLINE_EMAIL_PROVIDER,
    METERLINE_SES_FROM_EMAIL: process.env.METERLINE_SES_FROM_EMAIL,
  };
  process.env.METERLINE_EMAIL_PROVIDER = "ses";
  process.env.METERLINE_SES_FROM_EMAIL = "from@example.com";
  try {
    const fixture = monitorFixture();
    let checks = 0;
    let sends = 0;
    const check = async () => {
      checks++;
      return { prices: newPricing.prices, checks: [{ provider: "openai", status: "verified", sources: providerSources("openai") }] };
    };
    const send = async (_provider, to, _origin, reportId, version) => {
      sends++;
      assert.equal(to, "private@example.com");
      assert.equal(reportId, id);
      assert.equal(version, 1);
    };
    const run = () => runPricingMonitor(fixture.stores, "https://meterline.example", check, send);
    const [first, duplicate] = await Promise.all([run(), run()]);
    assert.equal(first.reportsAffected, 1);
    assert.equal(first.reportsRecalculated, 1);
    assert.equal(first.emailsSent, 1);
    assert.equal(duplicate.status, "locked");
    assert.equal((await run()).status, "already checked");
    assert.equal(checks, 1);
    assert.equal(sends, 1);
    assert.equal(fixture.events.length, 1);
    assert.equal(fixture.events[0].state, "sent");
    assert.equal(fixture.reports[1].pricingVersion, 0);
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("cron authentication rejects missing and wrong credentials", async () => {
  const original = process.env.CRON_SECRET;
  try {
    delete process.env.CRON_SECRET;
    const request = new Request("https://meterline.example/api/cron/pricing");
    assert.equal((await cron(request)).status, 503);
    process.env.CRON_SECRET = "test-cron-secret";
    assert.equal((await cron(request)).status, 401);
    assert.equal((await cron(new Request(request, { headers: { Authorization: "Bearer wrong" } }))).status, 401);
  } finally {
    if (original === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = original;
  }
});

test("transactional alert link is public-only and the Resend key is stable per version", async (t) => {
  const original = { key: process.env.METERLINE_RESEND_API_KEY, from: process.env.METERLINE_RESEND_FROM_EMAIL };
  process.env.METERLINE_RESEND_API_KEY = "mock-key";
  process.env.METERLINE_RESEND_FROM_EMAIL = "from@example.com";
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://api.resend.com/emails");
    requests.push({ key: init.headers["Idempotency-Key"], body: JSON.parse(init.body) });
    return Response.json({ id: "mock-response" });
  });
  try {
    const send = (version) => sendPriceAlertEmail("resend", "private@example.com", "https://meterline.example",
      id, version, { previousSavings: 100, newSavings: 175, recommendations: [] });
    await send(1);
    await send(1);
    await send(2);
    assert.equal(requests[0].key, requests[1].key);
    assert.notEqual(requests[0].key, requests[2].key);
    assert.deepEqual(requests[0].body.to, ["private@example.com"]);
    assert.equal(requests[0].body.text.match(/https:\/\/\S+/)?.[0], "https://meterline.example/reports/" + id);
    assert.ok(!requests[0].body.html.includes("private@example.com"));
  } finally {
    for (const [key, value] of [["METERLINE_RESEND_API_KEY", original.key], ["METERLINE_RESEND_FROM_EMAIL", original.from]]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
