import { eligibleCandidates } from "./cost-engine.ts";
import { models, type ModelId } from "./model-registry.ts";
import type { PriceAlertPreference } from "./price-alert-preference.ts";
import type { ModelPrice } from "./pricing.ts";
import type { PublicReportSnapshot } from "./report-schema.ts";

export function reportPriceDependencies(snapshot: PublicReportSnapshot) {
  const keys = new Set<string>();
  snapshot.workloads.forEach((workload, index) => {
    const add = (id: ModelId, field: keyof ModelPrice) => keys.add(id + ":" + field);
    const standard = (id: ModelId) => {
      add(id, "input");
      if (workload.outputTokens > 0) add(id, "output");
    };
    const selected = snapshot.report.lines[index].comparisonModel.id;
    standard(workload.currentModel);
    standard(selected);

    const model = models[selected];
    const online = model.batch.status !== "priced" || workload.batchPercent < 100;
    for (const { id } of eligibleCandidates(workload)) {
      if ((workload.comparisonMode ?? "auto") === "auto" || (online && workload.routingPercent > 0 && models[id].size === "small")) {
        standard(id);
      }
    }
    if (workload.batchPercent > 0 && model.batch.status === "priced") {
      add(selected, "batchInput");
      if (workload.outputTokens > 0) add(selected, "batchOutput");
    }
    if (online && model.cache.status === "priced" && workload.cacheHitPercent > 0 && workload.prefixPercent > 0 &&
        workload.inputTokens > (model.cache.uncachedTail ?? 0) &&
        Math.floor(workload.inputTokens * workload.prefixPercent / 100) >= (model.cache.minPrefix ?? 0)) {
      add(selected, "cacheRead");
      if (workload.cacheHitPercent < 100) add(selected, "cacheWrite");
    }
  });
  return [...keys].sort();
}

function recommendation(snapshot: PublicReportSnapshot) {
  return snapshot.report.lines.map((line) => ({
    ids: [line.comparisonModel.id, line.routingModel?.id ?? null],
    label: line.routingModel ? line.comparisonModel.label + " (routes to " + line.routingModel.label + ")" : line.comparisonModel.label,
  }));
}

export function priceAlertDetails(previous: PublicReportSnapshot, next: PublicReportSnapshot, preference: PriceAlertPreference) {
  const oldRecommendation = recommendation(previous);
  const newRecommendation = recommendation(next);
  const changed = oldRecommendation.flatMap(({ ids, label }, index) =>
    ids.some((id, position) => id !== newRecommendation[index].ids[position])
      ? [{ workload: index + 1, previous: label, next: newRecommendation[index].label }]
      : [],
  );

  const oldSavings = previous.report.monthlySavings;
  const newSavings = next.report.monthlySavings;
  const delta = Math.abs(newSavings - oldSavings);
  // Zero and negative baselines have no percentage threshold.
  const meetsThreshold = preference.type === "absolute"
    ? delta >= preference.threshold
    : oldSavings > 0 && delta * 100 >= oldSavings * preference.threshold;
  if (!meetsThreshold && !(preference.notifyOnRecommendationChange && changed.length)) return null;

  return { previousSavings: oldSavings, newSavings, recommendations: changed };
}

export type AlertDetails = NonNullable<ReturnType<typeof priceAlertDetails>>;
