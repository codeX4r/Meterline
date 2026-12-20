import assert from "node:assert/strict";
import test from "node:test";
import { duplicateDraft, newDraft, parseDrafts } from "../src/lib/workload-draft.ts";

test("new workload defaults to automatic comparison", () => {
  assert.equal(newDraft(1).comparisonMode, "auto");
  assert.equal(newDraft(2).comparisonModelId, undefined);
});

test("old saved workload migrates to auto and preserves its former manual target", () => {
  const old = { ...newDraft(1) };
  delete old.comparisonMode;
  const restored = parseDrafts(JSON.stringify([{ ...old, comparisonModel: "gpt-5.4-mini" }]));
  assert.equal(restored[0].comparisonMode, "auto");
  assert.equal(restored[0].comparisonModelId, "gpt-5.4-mini");
  assert.equal("comparisonModel" in restored[0], false);
});

test("switching modes retains the chosen manual model in persisted state", () => {
  const manual = { ...newDraft(1), comparisonMode: "specific-model", comparisonModelId: "gpt-5.4-mini" };
  const keep = { ...manual, comparisonMode: "keep-current" };
  const restored = parseDrafts(JSON.stringify([keep]));
  assert.equal(restored[0].comparisonMode, "keep-current");
  assert.equal(restored[0].comparisonModelId, "gpt-5.4-mini");
  assert.equal(parseDrafts(JSON.stringify([{ ...restored[0], comparisonMode: "specific-model" }]))[0].comparisonModelId, "gpt-5.4-mini");
  assert.equal(parseDrafts(JSON.stringify([{ ...restored[0], comparisonModelId: undefined }]))[0].comparisonMode, "keep-current");
});

test("duplicating a workload retains its comparison preference and target", () => {
  const manual = { ...newDraft(1), comparisonMode: "specific-model", comparisonModelId: "gpt-5.4-mini" };
  const copy = duplicateDraft(manual, 2);
  assert.deepEqual(copy, { ...manual, id: 2 });
  assert.equal(manual.id, 1);
});
