import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { getServerStore } from "../src/lib/server-store.ts";
import { leadFieldsSchema, reportSaveRequestSchema } from "../src/lib/report-schema.ts";

// Resolve the same source alias as Next.js without adding a test runner.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  },
});
const { POST } = await import("../src/app/api/reports/route.ts");

const workload = {
  currentModel: "gpt-5.4", comparisonMode: "specific-model", comparisonModelId: "gpt-5.4-mini", requests: 1000,
  inputTokens: 2000, outputTokens: 100, task: "code", quality: "balanced",
  prefixPercent: 0, cacheHitPercent: 0, batchPercent: 0, routingPercent: 0, committed: false,
};

function environment(t, values) {
  for (const [name, value] of Object.entries(values)) {
    const previous = process.env[name];
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
}

function request(ip, lead = { email: "private@example.com" }, key = crypto.randomUUID()) {
  return new Request("https://meterline.example/api/reports", {
    method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({ workloads: [workload], lead, idempotencyKey: key }),
  });
}

for (const lead of [undefined, {}, { email: "" }, { email: "   " }, { email: "bad" }, { email: "a@example" }]) {
  test(`rejects invalid lead ${JSON.stringify(lead)} before side effects`, async (t) => {
    assert.equal(leadFieldsSchema.safeParse(lead).success, false);
    assert.equal(reportSaveRequestSchema.safeParse({ workloads: [workload], lead, idempotencyKey: crypto.randomUUID() }).success, false);
    const fetch = t.mock.method(globalThis, "fetch", () => { throw new Error("Unexpected network side effect"); });
    // Explicitly omit the lead for the missing-lead case.
    const req = lead === undefined ? new Request("https://meterline.example/api/reports", {
      method: "POST", body: JSON.stringify({ workloads: [workload], idempotencyKey: crypto.randomUUID() }),
    }) : request("invalid", lead);
    const response = await POST(req);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, "INVALID_REQUEST");
    assert.equal(fetch.mock.callCount(), 0);
  });
}

test("requires only email and normalizes whitespace", () => {
  assert.deepEqual(leadFieldsSchema.parse({ email: " person@example.com " }), { email: "person@example.com" });
});

test("reports are limited per IP before saving or emailing, independently of intake", async (t) => {
  environment(t, {
    NODE_ENV: "test", METERLINE_DEV_STORAGE: "memory", METERLINE_EMAIL_PROVIDER: "resend",
    METERLINE_RESEND_API_KEY: "test-key", METERLINE_RESEND_FROM_EMAIL: "reports@example.com",
  });
  const store = getServerStore();
  const save = t.mock.method(store, "putReportSnapshot");
  const email = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://api.resend.com/emails");
    assert.ok(JSON.parse(init.body).attachments.length > 0);
    return Response.json({ id: "test-email" });
  });
  const ip = "198.51.100.71";
  // Existing intake uses the raw IP key; exhausting it must not affect reports.
  for (let i = 0; i < 6; i++) await store.consumeRateLimit(ip, 900_000, 5);
  for (let i = 0; i < 5; i++) {
    const response = await POST(request(`${ip}, 192.0.2.${i}`, { email: `person${i}@example.com` }));
    assert.equal(response.status, 201);
    const { data } = await response.json();
    const snapshot = await store.getReportSnapshot(data.reportId);
    assert.ok(snapshot);
    assert.equal(JSON.stringify(snapshot).includes("@example.com"), false);
  }
  const blocked = await POST(request(ip));
  assert.equal(blocked.status, 429);
  assert.equal((await blocked.json()).error.code, "RATE_LIMITED");
  assert.ok(Number(blocked.headers.get("Retry-After")) > 0);
  assert.equal(blocked.headers.get("Cache-Control"), "no-store");
  assert.equal(save.mock.callCount(), 5);
  assert.equal(email.mock.callCount(), 5);
  assert.equal((await POST(request("198.51.100.72"))).status, 201);
  const now = Date.now();
  t.mock.method(Date, "now", () => now + 900_001);
  assert.equal((await POST(request(ip))).status, 201);
});

test("production Redis denial and outages fail closed without persistence or email", async (t) => {
  environment(t, {
    NODE_ENV: "production", METERLINE_DEV_STORAGE: "memory",
    METERLINE_REDIS_REST_URL: "https://redis.example.test", METERLINE_REDIS_REST_TOKEN: "private-token",
    METERLINE_SUPABASE_URL: undefined, METERLINE_SUPABASE_SERVICE_ROLE_KEY: undefined,
  });
  t.mock.method(console, "error", () => {});
  for (const unavailable of [false, true]) {
    const fetch = t.mock.method(globalThis, "fetch", async (url, init) => {
      assert.equal(url, "https://redis.example.test");
      const command = JSON.parse(init.body);
      assert.equal(command[0], "EVAL");
      assert.match(command[1], /INCR/);
      assert.match(command[3], /^meterline:rate:/);
      assert.deepEqual(command.slice(4), ["900000", "5"]);
      return unavailable ? Response.json({ error: "private-token private-host" }, { status: 503 }) : Response.json({ result: [0, 123000] });
    });
    const response = await POST(request("198.51.100.73"));
    assert.equal(response.status, unavailable ? 503 : 429);
    const body = await response.text();
    assert.equal(body.includes("private"), false);
    assert.equal(body.includes("REDIS"), false);
    assert.equal(fetch.mock.callCount(), 1);
    fetch.mock.restore();
  }
});
