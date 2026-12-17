import assert from "node:assert/strict";
import test from "node:test";
import {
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
  comparisonModel: "gpt-5.4-mini",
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
