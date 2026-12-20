import assert from "node:assert/strict";
import test from "node:test";
import {
  buildReportSnapshot,
  createReportOgData,
  createReportId,
  readReportSnapshot,
  saveReportSnapshot,
} from "../src/lib/report-service.ts";
import { publicReportSnapshotSchema } from "../src/lib/report-schema.ts";
import {
  createMemoryStoreForTests,
  getServerStore,
  getStoreConfigurationStatus,
  StoreUnavailable,
} from "../src/lib/server-store.ts";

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

function supabaseStore(t, key = "sb_secret_test-server-key") {
  const values = {
    NODE_ENV: "production",
    METERLINE_REDIS_REST_URL: "https://redis.example.test",
    METERLINE_REDIS_REST_TOKEN: "test-redis-token",
    METERLINE_SUPABASE_URL: "https://database.example.test",
    METERLINE_SUPABASE_SERVICE_ROLE_KEY: key,
  };
  for (const [name, value] of Object.entries(values)) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
  return getServerStore();
}

test("Supabase persists and retrieves immutable reports with safe idempotent retries", async (t) => {
  const store = supabaseStore(t);
  let persisted;
  let lead;
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(input);
    // A report save/read never sends a Redis command or calls an LLM.
    assert.equal(url.origin, "https://database.example.test");
    assert.equal(init.headers.apikey, "sb_secret_test-server-key");
    assert.equal(init.headers.Authorization, undefined);
    assert.equal(init.cache, "no-store");
    calls += 1;
    if (url.pathname === "/rest/v1/meterline_reports" && init.method === "POST") {
      assert.equal(url.searchParams.get("on_conflict"), "idempotency_key");
      assert.equal(init.headers.Prefer, "resolution=ignore-duplicates,return=representation");
      if (persisted) return Response.json([]);
      persisted = JSON.parse(init.body);
      return Response.json([persisted], { status: 201 });
    }
    if (url.pathname === "/rest/v1/meterline_report_leads") {
      if (!lead) lead = JSON.parse(init.body);
      return new Response(null, { status: 201 });
    }
    assert.ok(url.searchParams.has("id") || url.searchParams.has("idempotency_key"));
    return Response.json([persisted]);
  });
  const first = await saveReportSnapshot([{ ...workload, comparisonMode: "auto" }], { email: "private@example.com", company: "Private Co" }, "supabase-retry-key-001", { store });
  const retry = await saveReportSnapshot([{ ...workload, requests: 2_000_000 }], { email: "private@example.com" }, "supabase-retry-key-001", { store });
  assert.deepEqual(retry, first);
  assert.deepEqual(await readReportSnapshot(first.reportId, store), first);
  assert.equal(calls, 6);
  assert.equal(persisted.reportId, undefined);
  assert.equal(persisted.company, undefined);
  assert.deepEqual(persisted.report.lines[0].candidates.map(({ model }) => model.id), ["gpt-5.4-mini", "gpt-6.2-sol"]);
  assert.equal(persisted.report.lines[0].candidates[0].quality, "balanced");
  assert.ok(persisted.report.lines[0].candidates[0].tradeoff);
  assert.ok(persisted.report.lines[0].candidates[0].evidenceSource.startsWith("https://"));
  assert.equal(lead.company, "Private Co");
  assert.equal(lead.price_drop_alert, false);
  assert.equal(JSON.stringify(first).includes("Private Co"), false);
});

test("low-savings notification intent persists privately in Supabase", async (t) => {
  const store = supabaseStore(t);
  let savedReport;
  let savedLead;
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const path = new URL(input).pathname;
    if (path === "/rest/v1/meterline_reports") {
      savedReport = JSON.parse(init.body);
      return Response.json([savedReport], { status: 201 });
    }
    savedLead = JSON.parse(init.body);
    return new Response(null, { status: 201 });
  });
  const low = { ...workload, requests: 1 };
  const snapshot = await saveReportSnapshot([low], { email: "private@example.com", priceDropAlert: true }, "low-alert-key-001", { store });
  assert.ok(snapshot.report.monthlySavings < 50);
  assert.equal(savedLead.price_drop_alert, true);
  assert.equal(savedLead.email, "private@example.com");
  assert.deepEqual(savedReport.workloads, snapshot.workloads);
  assert.equal(JSON.stringify(snapshot).includes("private@example.com"), false);
  assert.equal(JSON.stringify(snapshot).includes("priceDropAlert"), false);
  assert.equal(JSON.stringify(snapshot).includes("price_drop_alert"), false);
});

test("normal-savings reports cannot register a price-drop alert", async () => {
  const store = createMemoryStoreForTests();
  let storedLead;
  const put = store.putReportSnapshot.bind(store);
  store.putReportSnapshot = (...args) => { storedLead = args[1]; return put(...args); };
  const snapshot = await saveReportSnapshot([workload], { email: "private@example.com", priceDropAlert: true }, "normal-alert-key-001", { store });
  assert.ok(snapshot.report.monthlySavings >= 50);
  assert.equal(storedLead.priceDropAlert, false);
});

test("Supabase retains Authorization for legacy service-role JWTs", async (t) => {
  const store = supabaseStore(t, "legacy-service-role-jwt");
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    assert.equal(init.headers.Authorization, "Bearer legacy-service-role-jwt");
    return Response.json([]);
  });
  assert.equal(await readReportSnapshot(createReportId(), store), null);
});

for (const status of [401, 403, 500]) {
  test(`Supabase HTTP ${status} fails closed with safe diagnostics`, async (t) => {
    const store = supabaseStore(t);
    let calls = 0;
    t.mock.method(globalThis, "fetch", async () => {
      calls += 1;
      return Response.json({ code: "42501", message: "private row and credential data" }, { status });
    });
    await assert.rejects(saveReportSnapshot([workload], { email: "private@example.com" }, "failure-key-00001", { store }), (error) => {
      assert.ok(error instanceof StoreUnavailable);
      assert.deepEqual(error.diagnostics, {
        service: "supabase", operation: "POST /meterline_reports", status, code: "42501",
      });
      assert.equal(JSON.stringify(error).includes("private row"), false);
      return true;
    });
    assert.equal(calls, 1); // No write retries or fallback to another store.
  });
}

test("Supabase network failures do not become missing reports", async (t) => {
  const store = supabaseStore(t);
  t.mock.method(globalThis, "fetch", async () => { throw new Error("private connection details"); });
  await assert.rejects(readReportSnapshot(createReportId(), store), (error) => {
    assert.ok(error instanceof StoreUnavailable);
    assert.equal(error.diagnostics.service, "supabase");
    assert.equal(error.message.includes("private connection"), false);
    return true;
  });
});

test("partial Supabase configuration cannot silently select expiring Redis reports", (t) => {
  supabaseStore(t);
  delete process.env.METERLINE_SUPABASE_SERVICE_ROLE_KEY;
  assert.deepEqual(getStoreConfigurationStatus().missing, ["METERLINE_SUPABASE_SERVICE_ROLE_KEY"]);
  assert.throws(() => getServerStore(), StoreUnavailable);
});

test("atomic budget reservations never cross the daily ceiling", async () => {
  const store = createMemoryStoreForTests();
  const results = await Promise.all(
    Array.from({ length: 30 }, () => store.reserveBudget("2026-12-17", 0.25, 5, 172_800)),
  );
  assert.equal(results.filter(Boolean).length, 20);
});

test("budget reconciliation releases failed reservations", async () => {
  const store = createMemoryStoreForTests();
  assert.equal(await store.reserveBudget("2026-12-17", 5, 5, 172_800), true);
  await store.reconcileBudget("2026-12-17", 5, 0);
  assert.equal(await store.reserveBudget("2026-12-17", 5, 5, 172_800), true);
});

test("shared rate limit denies the sixth request", async () => {
  const store = createMemoryStoreForTests();
  const results = await Promise.all(
    Array.from({ length: 6 }, () => store.consumeRateLimit("198.51.100.7", 900_000, 5)),
  );
  assert.equal(results.filter((result) => result.allowed).length, 5);
  assert.equal(results.at(-1)?.allowed, false);
});

test("unavailable production store fails closed", () => {
  const url = process.env.METERLINE_REDIS_REST_URL;
  const token = process.env.METERLINE_REDIS_REST_TOKEN;
  delete process.env.METERLINE_REDIS_REST_URL;
  delete process.env.METERLINE_REDIS_REST_TOKEN;
  try {
    assert.throws(() => getServerStore(), StoreUnavailable);
  } finally {
    if (url === undefined) delete process.env.METERLINE_REDIS_REST_URL;
    else process.env.METERLINE_REDIS_REST_URL = url;
    if (token === undefined) delete process.env.METERLINE_REDIS_REST_TOKEN;
    else process.env.METERLINE_REDIS_REST_TOKEN = token;
  }
});

test("reports exact safe names for missing report-store variables", () => {
  const url = process.env.METERLINE_REDIS_REST_URL;
  const token = process.env.METERLINE_REDIS_REST_TOKEN;
  const mode = process.env.METERLINE_DEV_STORAGE;
  delete process.env.METERLINE_REDIS_REST_URL;
  delete process.env.METERLINE_REDIS_REST_TOKEN;
  delete process.env.METERLINE_DEV_STORAGE;
  try {
    assert.deepEqual(getStoreConfigurationStatus().missing, [
      "METERLINE_REDIS_REST_URL",
      "METERLINE_REDIS_REST_TOKEN",
    ]);
  } finally {
    if (url === undefined) delete process.env.METERLINE_REDIS_REST_URL;
    else process.env.METERLINE_REDIS_REST_URL = url;
    if (token === undefined) delete process.env.METERLINE_REDIS_REST_TOKEN;
    else process.env.METERLINE_REDIS_REST_TOKEN = token;
    if (mode === undefined) delete process.env.METERLINE_DEV_STORAGE;
    else process.env.METERLINE_DEV_STORAGE = mode;
  }
});

test("Redis-only production configuration does not require Supabase", () => {
  const values = {
    redisUrl: process.env.METERLINE_REDIS_REST_URL,
    redisToken: process.env.METERLINE_REDIS_REST_TOKEN,
    supabaseUrl: process.env.METERLINE_SUPABASE_URL,
    supabaseKey: process.env.METERLINE_SUPABASE_SERVICE_ROLE_KEY,
    mode: process.env.METERLINE_DEV_STORAGE,
  };
  process.env.METERLINE_REDIS_REST_URL = "https://redis.example.test";
  process.env.METERLINE_REDIS_REST_TOKEN = "test-token";
  delete process.env.METERLINE_SUPABASE_URL;
  delete process.env.METERLINE_SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.METERLINE_DEV_STORAGE;
  try {
    assert.doesNotThrow(() => getServerStore());
    assert.deepEqual(getStoreConfigurationStatus().missing, []);
  } finally {
    for (const [name, value] of [
      ["METERLINE_REDIS_REST_URL", values.redisUrl],
      ["METERLINE_REDIS_REST_TOKEN", values.redisToken],
      ["METERLINE_SUPABASE_URL", values.supabaseUrl],
      ["METERLINE_SUPABASE_SERVICE_ROLE_KEY", values.supabaseKey],
      ["METERLINE_DEV_STORAGE", values.mode],
    ]) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("explicit development storage returns one reload-stable store", () => {
  const url = process.env.METERLINE_REDIS_REST_URL;
  const token = process.env.METERLINE_REDIS_REST_TOKEN;
  const mode = process.env.METERLINE_DEV_STORAGE;
  const nodeEnv = process.env.NODE_ENV;
  delete process.env.METERLINE_REDIS_REST_URL;
  delete process.env.METERLINE_REDIS_REST_TOKEN;
  process.env.METERLINE_DEV_STORAGE = "memory";
  process.env.NODE_ENV = "development";
  try {
    assert.equal(getServerStore(), getServerStore());
  } finally {
    if (url === undefined) delete process.env.METERLINE_REDIS_REST_URL;
    else process.env.METERLINE_REDIS_REST_URL = url;
    if (token === undefined) delete process.env.METERLINE_REDIS_REST_TOKEN;
    else process.env.METERLINE_REDIS_REST_TOKEN = token;
    if (mode === undefined) delete process.env.METERLINE_DEV_STORAGE;
    else process.env.METERLINE_DEV_STORAGE = mode;
    if (nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = nodeEnv;
  }
});

test("snapshots are validated, immutable, idempotent, and pricing-versioned", async () => {
  const store = createMemoryStoreForTests();
  const idempotencyKey = "report-save-key-001";
  const first = await saveReportSnapshot(
    [workload],
    { email: "private@example.com", company: "Private Co", role: "Lead", spendBand: "1k-10k" },
    idempotencyKey,
    { store, reportId: createReportId() },
  );
  const retry = await saveReportSnapshot(
    [{ ...workload, requests: 2_000_000 }],
    { email: "different@example.com" },
    idempotencyKey,
    { store },
  );
  assert.equal(retry.reportId, first.reportId);
  assert.equal(retry.catalogChecked, "2026-12-17");
  assert.equal(retry.schemaVersion, 1);
  assert.equal(JSON.stringify(retry).includes("private@example.com"), false);
  assert.equal(JSON.stringify(retry).includes("Private Co"), false);
  assert.deepEqual(await readReportSnapshot(first.reportId, store), first);
});

test("ranked options and trade-offs survive public persistence without lead fields", async () => {
  const store = createMemoryStoreForTests();
  const extraction = { ...workload, requests: 22_000, inputTokens: 4_000, outputTokens: 1_000, task: "extraction", quality: "economy", comparisonMode: "auto", prefixPercent: 0, cacheHitPercent: 0, batchPercent: 0 };
  const snapshot = await saveReportSnapshot([extraction], { email: "private@example.com" }, "options-save-key-001", { store });
  const [line] = (await readReportSnapshot(snapshot.reportId, store)).report.lines;
  assert.equal(line.comparisonModel.id, "claude-haiku-5-5");
  assert.deepEqual(line.candidates.map(({ model }) => model.id), ["claude-haiku-5-5", "gpt-6-luna"]);
  assert.equal(line.currentMonthly, 550);
  for (const candidate of line.candidates) {
    assert.equal(candidate.monthly, 19.8);
    assert.equal(candidate.monthlySavings, 530.2);
    assert.equal(candidate.quality, "economy");
    assert.ok(candidate.tradeoff.length > 0);
    assert.ok(candidate.evidenceSummary.length > 0);
    assert.ok(candidate.evidenceSource.startsWith("https://"));
    assert.ok(candidate.model.pricingSource.startsWith("https://"));
  }
  assert.equal(JSON.stringify(line).includes("private@example.com"), false);
});

test("report snapshots retain each comparison mode and migrate old workload inputs", () => {
  const manual = buildReportSnapshot([workload]);
  assert.equal(manual.workloads[0].comparisonMode, "specific-model");
  assert.equal(manual.report.lines[0].comparisonModel.id, "gpt-5.4-mini");
  assert.equal(manual.report.lines[0].comparisonMode, "specific-model");
  assert.equal(manual.report.lines[0].primaryMonthly, 1950);
  assert.equal(manual.report.lines[0].selectedEvidence.quality, "balanced");

  const keep = buildReportSnapshot([{ ...workload, comparisonMode: "keep-current" }]);
  assert.equal(keep.report.lines[0].comparisonMode, "keep-current");
  assert.equal(keep.report.lines[0].comparisonModel.id, "gpt-5.4");
  assert.equal(keep.report.lines[0].modelSavings, 0);

  const old = { ...workload, comparisonModel: workload.comparisonModelId };
  delete old.comparisonMode;
  delete old.comparisonModelId;
  const automatic = buildReportSnapshot([old]);
  assert.equal(automatic.workloads[0].comparisonMode, "auto");
  assert.equal(automatic.report.lines[0].comparisonMode, "auto");
  assert.ok(automatic.report.lines[0].candidates.length > 0);
});

test("older public reports without ranked options still load", async () => {
  const store = createMemoryStoreForTests();
  const snapshot = await saveReportSnapshot([workload], { email: "private@example.com" }, "legacy-save-key-001", { store });
  const legacy = structuredClone(snapshot);
  delete legacy.report.lines[0].candidates;
  delete legacy.report.lines[0].comparisonMode;
  delete legacy.report.lines[0].primaryMonthly;
  delete legacy.report.lines[0].selectedEvidence;
  delete legacy.workloads[0].comparisonMode;
  legacy.workloads[0].comparisonModel = legacy.workloads[0].comparisonModelId;
  delete legacy.workloads[0].comparisonModelId;
  const oldStore = { ...store, async getReportSnapshot() { return legacy; } };
  const loaded = await readReportSnapshot(snapshot.reportId, oldStore);
  assert.equal(loaded.report.lines[0].candidates, undefined);
  assert.equal(loaded.report.lines[0].comparisonMode, undefined);
  assert.equal(loaded.workloads[0].comparisonMode, "auto");
});

test("public reads return not found for invalid or unknown IDs", async () => {
  const store = createMemoryStoreForTests();
  assert.equal(await readReportSnapshot("bad", store), null);
  assert.equal(await readReportSnapshot("AAAAAAAAAAAAAAAAAAAAAAAA", store), null);
});

test("public schema rejects private fields and persisted OG data is allowlisted", async () => {
  const store = createMemoryStoreForTests();
  const snapshot = await saveReportSnapshot(
    [workload],
    { email: "private@example.com", company: "Private Co" },
    "og-fixture-key-001",
    { store, reportId: "AAAAAAAAAAAAAAAAAAAAAAAA" },
  );
  assert.equal(publicReportSnapshotSchema.safeParse({ ...snapshot, email: "private@example.com" }).success, false);
  const og = createReportOgData(snapshot);
  assert.equal(og.brand, "Meterline");
  assert.equal(og.savings.includes("$"), true);
  assert.equal(JSON.stringify(og).includes("private@example.com"), false);
  assert.equal(JSON.stringify(og).includes("gpt"), false);
});
