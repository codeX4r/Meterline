import { z } from "zod";
import { inferredFieldNames } from "./intake-schema.ts";
import { modelIds } from "./model-registry.ts";

export const maxRows = 50;
const storageKey = "meterline.workloads.v1";
const draftSchema = z.object({
  id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER - maxRows),
  currentModel: z.union([z.enum(modelIds), z.literal("")]),
  comparisonMode: z.enum(["auto", "keep-current", "specific-model"]).default("auto"),
  comparisonModelId: z.enum(modelIds).optional(),
  comparisonModel: z.union([z.enum(modelIds), z.literal("auto"), z.literal("")]).optional(),
  task: z.union([z.enum(["chat", "extraction", "summarization", "code", "rag", "agentic"]), z.literal("")]),
  quality: z.union([z.enum(["frontier", "balanced", "economy"]), z.literal("")]),
  committed: z.boolean(),
  requests: z.string().max(32),
  inputTokens: z.string().max(32),
  outputTokens: z.string().max(32),
  prefixPercent: z.string().max(32),
  cacheHitPercent: z.string().max(32),
  batchPercent: z.string().max(32),
  routingPercent: z.string().max(32),
  inferredFields: z.array(z.enum(inferredFieldNames)).default([]),
});

export type Draft = z.infer<typeof draftSchema>;

export function newDraft(id: number): Draft {
  return {
    id, currentModel: "gpt-5.4", comparisonMode: "auto", task: "chat", quality: "balanced",
    committed: false, requests: "", inputTokens: "", outputTokens: "", prefixPercent: "0",
    cacheHitPercent: "0", batchPercent: "0", routingPercent: "0", inferredFields: [],
  };
}

export function duplicateDraft(row: Draft, id: number): Draft {
  return { ...row, id };
}

export function parseDrafts(stored: string | null): Draft[] {
  try {
    if (stored) {
      const result = z.array(draftSchema).min(1).max(maxRows).safeParse(JSON.parse(stored));
      if (result.success && new Set(result.data.map((row) => row.id)).size === result.data.length) {
        return result.data.map(({ comparisonModel, ...row }) => ({
          ...row,
          comparisonModelId: row.comparisonModelId ??
            (comparisonModel && comparisonModel !== "auto" ? comparisonModel : undefined),
        }));
      }
    }
  } catch {
    // Blocked storage and malformed JSON both fall back to a usable form.
  }
  return [newDraft(1)];
}

export function loadDrafts(): Draft[] {
  try {
    return parseDrafts(window.localStorage.getItem(storageKey));
  } catch {
    return [newDraft(1)];
  }
}

export function saveDrafts(rows: Draft[]) {
  window.localStorage.setItem(storageKey, JSON.stringify(rows));
}
