// Opt-in live check: npm run build && node tests/report-storage.integration.mjs
// Uses the configured database and one idempotent, synthetic report with no email.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";

const body = {
  workloads: [{
    currentModel: "gpt-5.4", comparisonModel: "gpt-5.4-mini", requests: 12000,
    inputTokens: 800, outputTokens: 120, task: "chat", quality: "balanced",
    prefixPercent: 0, cacheHitPercent: 0, batchPercent: 0, routingPercent: 0,
    committed: false,
  }],
  lead: {},
  idempotencyKey: "meterline-save-regression-20261219",
};

async function start(overrides = {}) {
  const listener = createServer();
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  const child = spawn(process.execPath, [
    "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port),
  ], {
    env: { ...process.env, NODE_ENV: "production", ...overrides },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  let logs = "";
  child.stdout.on("data", (data) => { logs += data; });
  child.stderr.on("data", (data) => { logs += data; });
  const stop = async () => {
    if (child.exitCode !== null) return;
    const exited = once(child, "exit");
    child.kill();
    await exited;
  };
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Production server startup timed out")), 30_000);
      const finish = (error) => {
        clearTimeout(timeout);
        child.stdout.off("data", ready);
        child.off("error", finish);
        child.off("exit", exited);
        if (error) reject(error);
        else resolve();
      };
      const ready = (data) => { if (String(data).includes("Ready")) finish(); };
      const exited = () => finish(new Error("Production server exited before readiness"));
      child.stdout.on("data", ready);
      child.once("error", finish);
      child.once("exit", exited);
    });
  } catch (error) {
    await stop();
    throw error;
  }
  return { origin: `http://127.0.0.1:${port}`, stop, logs: () => logs };
}

async function save(origin) {
  return fetch(`${origin}/api/reports`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(15_000),
  });
}

let reportId;
const first = await start();
try {
  const saved = await save(first.origin);
  assert.equal(saved.status, 201);
  ({ data: { reportId } } = await saved.json());
  assert.match(reportId, /^[A-Za-z0-9_-]{24}$/);
  const retry = await save(first.origin);
  assert.equal(retry.status, 201);
  assert.equal((await retry.json()).data.reportId, reportId);
} finally {
  await first.stop();
}

const restarted = await start();
try {
  const shared = await fetch(`${restarted.origin}/reports/${reportId}`);
  assert.equal(shared.status, 200);
  assert.match(await shared.text(), /LLM savings report/);
  const image = await fetch(`${restarted.origin}/reports/${reportId}/opengraph-image`);
  assert.equal(image.status, 200);
  assert.match(image.headers.get("content-type"), /^image\//);
  const missing = await fetch(`${restarted.origin}/reports/invalid`);
  assert.equal(missing.status, 404);
} finally {
  await restarted.stop();
}

// This override affects only our child process. It never changes .env or the DB.
const invalidKey = "sb_secret_intentionally_invalid_verification_key";
const failed = await start({ METERLINE_SUPABASE_SERVICE_ROLE_KEY: invalidKey });
let outageStatus;
try {
  const rejected = await save(failed.origin);
  assert.equal(rejected.status, 503);
  const payload = await rejected.json();
  assert.equal(payload.error.code, "STORE_UNAVAILABLE");
  assert.match(payload.error.message, /server configuration/);
  assert.equal(JSON.stringify(payload).includes(invalidKey), false);
  const report = await fetch(`${failed.origin}/reports/${reportId}`);
  assert.notEqual(report.status, 404);
  outageStatus = report.status;
  // The client error boundary renders after hydration. HTTP alone can verify
  // the server failure and metadata, without claiming a browser/UI check.
  const outageHtml = await report.text();
  assert.ok(outageHtml.includes("Report unavailable | Meterline"), "Outage metadata must not claim the report is missing");
  assert.equal(outageHtml.includes(invalidKey), false);
  assert.match(failed.logs(), /Report save storage failure/);
  assert.equal(failed.logs().includes(invalidKey), false);
} finally {
  await failed.stop();
}

console.log(JSON.stringify({
  reportId, productionSave: 201, idempotentRetry: true, persistedAfterRestart: true,
  sharedPage: 200, openGraphImage: 200, missingReport: 404,
  rejectedCredentials: 503, reportOutageStatus: outageStatus, outageMetadata: true, secretLeak: false,
}));
