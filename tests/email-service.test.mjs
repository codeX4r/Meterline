import test from "node:test";
import assert from "node:assert/strict";
import { buildReportSnapshot } from "../src/lib/report-service.ts";
import { getEmailConfigurationStatus, sendReportEmail } from "../src/lib/email-service.ts";

const envNames = [
  "METERLINE_EMAIL_PROVIDER",
  "METERLINE_RESEND_API_KEY",
  "METERLINE_RESEND_FROM_EMAIL",
  "METERLINE_EMAIL_FROM",
  "METERLINE_SES_FROM_EMAIL",
];
let previousEnv;

function setEnv(values) {
  previousEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  for (const name of envNames) delete process.env[name];
  Object.assign(process.env, values);
}

test.afterEach(() => {
  for (const name of envNames) {
    if (previousEnv?.[name] === undefined) delete process.env[name];
    else process.env[name] = previousEnv[name];
  }
  previousEnv = undefined;
});

function snapshot() {
  return buildReportSnapshot([{
    currentModel: "gpt-5.4",
  comparisonMode: "specific-model",
  comparisonModelId: "gpt-5.4-mini",
    requests: 1000,
    inputTokens: 100,
    outputTokens: 50,
    task: "chat",
    quality: "balanced",
    prefixPercent: 0,
    cacheHitPercent: 0,
    batchPercent: 0,
    routingPercent: 0,
    committed: false,
  }], "report123456789012345678");
}

function options(overrides = {}) {
  return {
    to: "person@example.com",
    reportUrl: "https://meterline.example/reports/report123456789012345678",
    idempotencyKey: "idempotency-key-1234",
    snapshot: snapshot(),
    ...overrides,
  };
}

test("reports Resend configuration without exposing values", () => {
  setEnv({ METERLINE_EMAIL_PROVIDER: "resend" });
  assert.deepEqual(getEmailConfigurationStatus(), {
    provider: "resend",
    configured: false,
    missing: ["METERLINE_RESEND_API_KEY", "METERLINE_RESEND_FROM_EMAIL or METERLINE_EMAIL_FROM"],
  });
});

test("fails before provider access when Resend configuration is missing", async (t) => {
  setEnv({ METERLINE_EMAIL_PROVIDER: "resend" });
  t.mock.method(globalThis, "fetch", async () => { throw new Error("provider must not be called"); });
  await assert.rejects(() => sendReportEmail(options()), /not configured/);
});

test("sends a validated Resend email with a stable idempotency key", async (t) => {
  setEnv({
    METERLINE_EMAIL_PROVIDER: "resend",
    METERLINE_RESEND_API_KEY: "re_test_secret",
    METERLINE_RESEND_FROM_EMAIL: "Meterline <onboarding@resend.dev>",
  });
  let request;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    request = init;
    return new Response("{}", { status: 200 });
  });
  await sendReportEmail(options());
  assert.equal(request.headers.Authorization, "Bearer re_test_secret");
  assert.equal(request.headers["Idempotency-Key"], "meterline-report-idempotency-key-1234");
  assert.match(request.body, /meterline\.example/);
  const payload = JSON.parse(request.body);
  assert.match(payload.html, /Hello,/);
  assert.match(payload.html, /Thank you for using Meterline/);
  assert.match(payload.html, /Estimated monthly savings/);
  assert.match(payload.html, /View full report/);
  assert.match(payload.text, /Hello,/);
  assert.match(payload.text, /Thank you for using Meterline/);
  assert.match(payload.text, /Current monthly spend/);
  assert.equal(payload.attachments[0].filename, "meterline-report-report123456789012345678.pdf");
  assert.match(Buffer.from(payload.attachments[0].content, "base64").toString("ascii", 0, 8), /^%PDF-1\.4/);
});

test("rejects invalid recipients and report snapshots before calling the provider", async (t) => {
  setEnv({ METERLINE_EMAIL_PROVIDER: "resend", METERLINE_RESEND_API_KEY: "re_test_secret", METERLINE_EMAIL_FROM: "from@example.com" });
  t.mock.method(globalThis, "fetch", async () => { throw new Error("provider must not be called"); });
  await assert.rejects(() => sendReportEmail(options({ to: "not-an-email" })));
  await assert.rejects(() => sendReportEmail(options({ snapshot: { ...snapshot(), reportId: "private" } })));
});

test("returns provider failures and timeouts without exposing response data", async (t) => {
  setEnv({ METERLINE_EMAIL_PROVIDER: "resend", METERLINE_RESEND_API_KEY: "re_test_secret", METERLINE_EMAIL_FROM: "from@example.com" });
  t.mock.method(globalThis, "fetch", async () => new Response("secret provider payload", { status: 503 }));
  await assert.rejects(() => sendReportEmail(options()), /Transactional email failed/);
  t.mock.method(globalThis, "fetch", async () => { throw new DOMException("timed out", "TimeoutError"); });
  await assert.rejects(() => sendReportEmail(options()), /timed out/);
});

test("retries with the same idempotency key", async (t) => {
  setEnv({ METERLINE_EMAIL_PROVIDER: "resend", METERLINE_RESEND_API_KEY: "re_test_secret", METERLINE_EMAIL_FROM: "from@example.com" });
  const keys = [];
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    keys.push(init.headers["Idempotency-Key"]);
    return new Response("{}", { status: 200 });
  });
  await sendReportEmail(options());
  await sendReportEmail(options());
  assert.deepEqual(keys, ["meterline-report-idempotency-key-1234", "meterline-report-idempotency-key-1234"]);
});
