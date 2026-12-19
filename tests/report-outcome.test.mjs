import assert from "node:assert/strict";
import test from "node:test";
import { reportOutcome } from "../src/lib/report-outcome.ts";

test("result treatments use strict savings thresholds", () => {
  assert.equal(reportOutcome(1_000.01), "meterline");
  assert.equal(reportOutcome(1_000), "standard");
  assert.equal(reportOutcome(50), "standard");
  assert.equal(reportOutcome(49.99), "price-drop");
  assert.equal(reportOutcome(0), "price-drop");
});
