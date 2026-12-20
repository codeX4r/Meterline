import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_DESCRIPTION_CHARS,
  getIntakeConfigurationStatus,
  runIntake,
  resetIntakeRuntimeForTests,
} from "../src/lib/intake-service.ts";
import { createMemoryStoreForTests } from "../src/lib/server-store.ts";

const config = {
  apiKey: "test-key",
  model: "test-intake-model",
  baseUrl: "https://provider.test/v1",
  dailyBudgetUsd: 5,
  reservationUsd: 0.25,
  timeoutMs: 10,
};

function output(overrides = {}) {
  return {
    workloads: [
      {
        currentModel: "gpt-5.4",
        comparisonModel: null,
        requests: 30_000,
        inputTokens: 1_000,
        outputTokens: 100,
        task: "chat",
        quality: "balanced",
        prefixPercent: 50,
        cacheHitPercent: 80,
        batchPercent: 0,
        routingPercent: 0,
        committed: false,
        inferredFields: ["requests", "prefixPercent"],
        ...overrides,
      },
    ],
  };
}

function providerResponse(value, status = 200) {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content: typeof value === "string" ? value : JSON.stringify(value) } }],
    }),
    { status, headers: { "content-type": "application/json" } },
  );
}

let store;

function setup() {
  resetIntakeRuntimeForTests();
  store = createMemoryStoreForTests();
}

function intake(description, dependencies = {}) {
  return runIntake(description, { ...dependencies, store });
}

test("accepts valid structured output and preserves inferred fields", async () => {
  setup();
  const result = await intake("30k chats with a repeated prefix", {
    config,
    ip: "valid",
    fetchImpl: async () => providerResponse(output()),
  });
  assert.equal(result.workloads[0].requests, 30_000);
  assert.deepEqual(result.workloads[0].inferredFields, ["requests", "prefixPercent"]);
});

test("preserves an explicitly extracted keep-current preference", async () => {
  setup();
  const result = await intake("Keep our current model for 30k chats", {
    config,
    ip: "keep-current",
    fetchImpl: async () => providerResponse(output({ comparisonModel: "keep-current" })),
  });
  assert.equal(result.workloads[0].comparisonModel, "keep-current");
});

test("formats Gemini OpenAI-compatible requests without deprecated temperature", async () => {
  setup();
  let requestUrl;
  let requestBody;
  const result = await intake("30k chats", {
    config: {
      ...config,
      model: "gemini-3.5-flash-lite",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
    },
    ip: "gemini-request",
    fetchImpl: async (url, init) => {
      requestUrl = url;
      requestBody = JSON.parse(init.body);
      return providerResponse(output());
    },
  });
  assert.equal(result.workloads.length, 1);
  assert.equal(requestUrl, "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
  assert.equal(requestBody.model, "gemini-3.5-flash-lite");
  assert.equal("temperature" in requestBody, false);
  assert.equal(requestBody.response_format.type, "json_schema");
  const workloads = requestBody.response_format.json_schema.schema.properties.workloads;
  assert.equal("maxItems" in workloads, false);
  assert.equal("minimum" in workloads.items.properties.requests, false);
  assert.equal("maximum" in workloads.items.properties.prefixPercent, false);
});

for (const baseUrl of [
  "https://generativelanguage.googleapis.com/v1beta/openai",
  "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  " https://generativelanguage.googleapis.com/v1beta/openai/chat/completions/ ",
]) {
  test(`normalizes intake endpoint ${baseUrl.trim()}`, async () => {
    setup();
    let requestUrl;
    await intake("30k chats", {
      config: { ...config, baseUrl },
      ip: "endpoint-test",
      fetchImpl: async (url) => {
        requestUrl = url;
        return providerResponse(output());
      },
    });
    assert.equal(requestUrl, "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
  });
}

test("rejects malformed provider JSON", async () => {
  setup();
  await assert.rejects(
    intake("chat workload", {
      config,
      ip: "malformed",
      fetchImpl: async () => providerResponse("not json"),
    }),
    (error) => error.code === "MALFORMED_OUTPUT",
  );
});

test("rejects invalid percentages and invalid token values", async () => {
  setup();
  await assert.rejects(
    intake("chat workload", {
      config,
      ip: "bad-percent",
      fetchImpl: async () => providerResponse(output({ prefixPercent: 101 })),
    }),
    (error) => error.code === "INVALID_OUTPUT",
  );

  setup();
  await assert.rejects(
    intake("chat workload", {
      config,
      ip: "bad-token",
      fetchImpl: async () => providerResponse(output({ inputTokens: 0 })),
    }),
    (error) => error.code === "INVALID_OUTPUT",
  );

  setup();
  await assert.rejects(
    intake("chat workload", {
      config,
      ip: "bad-inferred-field",
      fetchImpl: async () => providerResponse(output({ inferredFields: ["unknown"] })),
    }),
    (error) => error.code === "INVALID_OUTPUT",
  );
});

test("rejects unsupported model IDs", async () => {
  setup();
  await assert.rejects(
    intake("chat workload", {
      config,
      ip: "bad-model",
      fetchImpl: async () => providerResponse(output({ currentModel: "not-supported" })),
    }),
    (error) => error.code === "UNSUPPORTED_MODEL",
  );
});

test("rejects oversized descriptions before calling the provider", async () => {
  setup();
  let called = false;
  await assert.rejects(
    intake("x".repeat(MAX_DESCRIPTION_CHARS + 1), {
      config,
      ip: "large",
      fetchImpl: async () => {
        called = true;
        return providerResponse(output());
      },
    }),
    (error) => error.code === "INPUT_TOO_LARGE",
  );
  assert.equal(called, false);
});

test("fails closed when the budget policy is missing", async () => {
  setup();
  let called = false;
  await assert.rejects(
    intake("chat workload", {
      config: { ...config, dailyBudgetUsd: undefined },
      ip: "no-budget",
      fetchImpl: async () => {
        called = true;
        return providerResponse(output());
      },
    }),
    (error) => error.code === "BUDGET_NOT_CONFIGURED",
  );
  assert.equal(called, false);
});

test("reports safe names for missing intake configuration", () => {
  const status = getIntakeConfigurationStatus({});
  assert.deepEqual(status.missing, [
    "METERLINE_INTAKE_API_KEY",
    "METERLINE_INTAKE_MODEL",
    "METERLINE_INTAKE_DAILY_BUDGET_USD",
    "METERLINE_INTAKE_RESERVATION_USD",
    "METERLINE_REDIS_REST_URL",
    "METERLINE_REDIS_REST_TOKEN",
  ]);
});

test("explicit development mock reaches review data without a provider call", async () => {
  setup();
  let called = false;
  const result = await intake("local review-flow fixture", {
    config: { dailyBudgetUsd: 5, reservationUsd: 0.25, devMock: true },
    ip: "development-mock",
    fetchImpl: async () => {
      called = true;
      throw new Error("provider must not be called in mock mode");
    },
  });
  assert.equal(called, false);
  assert.equal(result.workloads[0].currentModel, "gpt-5.4");
  assert.ok(result.workloads[0].inferredFields.includes("requests"));
});

test("fails closed when configured daily budget exceeds the hard five-dollar ceiling", async () => {
  setup();
  await assert.rejects(
    intake("chat workload", {
      config: { ...config, dailyBudgetUsd: 5.01 },
      ip: "over-budget-policy",
      fetchImpl: async () => providerResponse(output()),
    }),
    (error) => error.code === "BUDGET_NOT_CONFIGURED",
  );
});

test("handles provider failure and timeout", async () => {
  setup();
  await assert.rejects(
    intake("chat workload", {
      config,
      ip: "provider-failure",
      fetchImpl: async () => providerResponse({}, 500),
    }),
    (error) => error.code === "PROVIDER_ERROR",
  );

  setup();
  await assert.rejects(
    intake("chat workload", {
      config,
      ip: "timeout",
      fetchImpl: async () => {
        const error = new Error("aborted");
        error.name = "AbortError";
        throw error;
      },
    }),
    (error) => error.code === "INTAKE_TIMEOUT",
  );
});

test("limits repeated attempts per IP", async () => {
  setup();
  const dependencies = {
    config,
    ip: "rate-limited",
    fetchImpl: async () => providerResponse(output()),
  };
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await intake("chat workload", dependencies);
  }
  await assert.rejects(
    intake("chat workload", dependencies),
    (error) => error.code === "RATE_LIMITED",
  );
});
