import { modelIds, models, qualityEvidence, type ModelId, type Model, type ModelCatalog, type Quality, type Task } from "./model-registry.ts";

export const taskLabels = {
  chat: "Chat",
  extraction: "Classification / extraction",
  summarization: "Summarization",
  code: "Code generation",
  rag: "RAG / Q&A",
  agentic: "Agentic / multi-step",
} satisfies Record<Task, string>;

export const qualityLabels = {
  frontier: "Must stay frontier",
  balanced: "Good enough is fine",
  economy: "Cheapest that works",
} satisfies Record<Quality, string>;

export const qualityTierLabels = {
  frontier: "Frontier",
  balanced: "Balanced",
  economy: "Economy",
} satisfies Record<Quality, string>;

export const maxRequests = 1_000_000_000;
export const committedDiscount = 0.2;
const qualityRank: Record<Quality, number> = { economy: 0, balanced: 1, frontier: 2 };
export type ComparisonMode = "auto" | "keep-current" | "specific-model";

export type Workload = {
  currentModel: ModelId;
  comparisonMode?: ComparisonMode;
  comparisonModelId?: ModelId;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  task: Task;
  quality: Quality;
  prefixPercent: number;
  cacheHitPercent: number;
  batchPercent: number;
  routingPercent: number;
  committed: boolean;
};

export function tokenProblem(model: Model, input: number, output: number) {
  if (input > (model.maxInput ?? model.context)) return `Input exceeds ${model.label}’s input limit.`;
  if (model.maxOutput !== null && output > model.maxOutput) return `Output exceeds ${model.label}’s output limit.`;
  if (input + output > model.context) return `Input and output together exceed ${model.label}’s context window.`;
  if (model.maxPricedInput !== undefined && input > model.maxPricedInput) {
    return `This estimate supports ${model.label} up to ${model.maxPricedInput.toLocaleString("en-US")} input tokens per request.`;
  }
}

function validate(workload: Workload) {
  if (workload.comparisonMode === "specific-model") {
    if (!workload.comparisonModelId) throw new RangeError("Choose a comparison model.");
    if (workload.comparisonModelId === workload.currentModel) throw new RangeError("Choose a different model from the current model.");
    const comparisonProblem = tokenProblem(models[workload.comparisonModelId], workload.inputTokens, workload.outputTokens);
    if (comparisonProblem) throw new RangeError(comparisonProblem);
  }
  if (!Number.isSafeInteger(workload.requests) || workload.requests < 1 || workload.requests > maxRequests) {
    throw new RangeError("Enter a whole monthly request count between 1 and 1 billion.");
  }
  if (!Number.isSafeInteger(workload.inputTokens) || workload.inputTokens < 1 ||
      !Number.isSafeInteger(workload.outputTokens) || workload.outputTokens < 0) {
    throw new RangeError("Enter whole token counts with at least one input token.");
  }
  for (const share of [workload.prefixPercent, workload.cacheHitPercent, workload.batchPercent, workload.routingPercent]) {
    if (!Number.isFinite(share) || share < 0 || share > 100) throw new RangeError("Shares must be between 0 and 100.");
  }
  const problem = tokenProblem(models[workload.currentModel], workload.inputTokens, workload.outputTokens);
  if (problem) throw new RangeError(problem);
}

function monthlyFigures(currentMonthly: number, optimizedMonthly: number) {
  const monthlySavings = currentMonthly - optimizedMonthly;
  return {
    currentMonthly,
    optimizedMonthly,
    monthlySavings,
    currentAnnual: currentMonthly * 12,
    optimizedAnnual: optimizedMonthly * 12,
    annualSavings: monthlySavings * 12,
  };
}

export function eligibleCandidates({ task, quality, inputTokens, outputTokens }: Workload) {
  return modelIds.flatMap((id) => {
    const evidence = qualityEvidence[id]?.[task];
    if (!evidence || qualityRank[evidence.quality] < qualityRank[quality] || tokenProblem(models[id], inputTokens, outputTokens)) return [];
    return [{ id, evidence }];
  });
}

export function estimateSavings(workload: Workload, catalog: ModelCatalog = models) {
  validate(workload);
  const { inputTokens, outputTokens, requests, task, quality } = workload;
  const input = requests * inputTokens / 1_000_000;
  const output = requests * outputTokens / 1_000_000;
  const standardCost = (m: Model) => input * m.input + output * m.output;
  const currentModel = catalog[workload.currentModel];
  const currentMonthly = standardCost(currentModel);
  const notices: string[] = [];
  const candidates = eligibleCandidates(workload).map(({ id, evidence }) => {
    const model = catalog[id];
    return { id, model, evidence, monthly: standardCost(model) };
  }).sort((a, b) => a.monthly - b.monthly || a.id.localeCompare(b.id, "en"));

  let selectedId = workload.currentModel;
  const comparisonMode = workload.comparisonMode ?? "auto";
  if (comparisonMode === "auto") {
    const best = candidates[0];
    if (!best) notices.push("No automatic switch. This catalog has no priced model with matching task evidence, quality and token limits.");
    else if (best.monthly < currentMonthly) selectedId = best.id;
    else if (best.id !== selectedId) notices.push("No automatic switch. No evidence-backed option is cheaper at standard rates.");
  } else if (comparisonMode === "specific-model") {
    selectedId = workload.comparisonModelId!;
  }

  const comparisonModel = catalog[selectedId];
  const primaryMonthly = standardCost(comparisonModel);
  const modelSavings = currentMonthly - primaryMonthly;
  const selectedEvidence = qualityEvidence[selectedId]?.[task];
  if (comparisonMode === "specific-model") {
    if (!selectedEvidence) notices.push("Manual comparison only. This model has no catalog quality evidence for the selected task.");
    else if (qualityRank[selectedEvidence.quality] < qualityRank[quality]) {
      notices.push("This model may not meet your selected quality requirement for this task.");
    }
  }

  const batchShare = comparisonModel.batch.status === "priced" ? workload.batchPercent / 100 : 0;
  const batchSavings = comparisonModel.batch.status === "priced"
    ? batchShare * (primaryMonthly - input * comparisonModel.batch.input - output * comparisonModel.batch.output)
    : 0;
  if (workload.batchPercent > 0 && comparisonModel.batch.status !== "priced") {
    notices.push(`Batch skipped. ${comparisonModel.batch.reason}`);
  }

  const onlineShare = 1 - batchShare;
  const prefixShare = workload.prefixPercent / 100;
  const hitShare = workload.cacheHitPercent / 100;
  const cache = comparisonModel.cache;
  let cacheSavings = 0;
  if (prefixShare > 0 && hitShare > 0 && onlineShare > 0) {
    if (cache.status !== "priced") {
      notices.push(`Caching skipped. ${cache.reason}`);
    } else if (cache.minPrefix !== null && Math.floor(inputTokens * prefixShare) < cache.minPrefix) {
      notices.push(`Caching skipped. The estimated repeated prefix is shorter than the ${cache.minPrefix}-token minimum.`);
    } else {
      const readSavings = hitShare * (comparisonModel.input - cache.read);
      const writePremium = (1 - hitShare) * (cache.write - comparisonModel.input);
      const eligibleShare = Math.min(prefixShare, Math.max(0, inputTokens - (cache.uncachedTail ?? 0)) / inputTokens);
      cacheSavings = input * onlineShare * eligibleShare * (readSavings - writePremium);
      if (cache.minPrefix === null) notices.push("The provider’s minimum cacheable prefix was not verified. This estimate assumes you measured or validated the cache hits.");
      if (cacheSavings <= 0) {
        cacheSavings = 0;
        notices.push("Caching skipped. Estimated cache writes offset the read savings.");
      }
    }
  }

  const onlineNet = primaryMonthly * onlineShare - cacheSavings;
  const route = workload.routingPercent > 0 && onlineShare > 0
    ? candidates.find((candidate) =>
        candidate.id !== selectedId && candidate.model.size === "small" && candidate.monthly * onlineShare < onlineNet)
    : undefined;
  const routingSavings = route
    ? (onlineNet - route.monthly * onlineShare) * workload.routingPercent / 100
    : 0;
  if (workload.routingPercent > 0 && !route) {
    notices.push("No routing savings. There is no remaining online traffic or no cheaper small model with matching evidence and token limits.");
  }

  const beforeCommit = primaryMonthly - batchSavings - cacheSavings - routingSavings;
  const committedSavings = workload.committed ? beforeCommit * committedDiscount : 0;
  return {
    ...monthlyFigures(currentMonthly, beforeCommit - committedSavings),
    modelSavings,
    primaryMonthly,
    batchSavings,
    cacheSavings,
    routingSavings,
    committedSavings,
    currentModel,
    comparisonModel,
    comparisonMode,
    selectedEvidence,
    routingModel: route?.model,
    candidates: comparisonMode === "auto"
      ? candidates.filter((candidate) => candidate.id !== workload.currentModel && candidate.monthly < currentMonthly).slice(0, 3)
      : [],
    notices,
  };
}

export function estimateReport(workloads: Workload[], catalog: ModelCatalog = models) {
  const lines = workloads.map((workload) => estimateSavings(workload, catalog));
  return {
    ...monthlyFigures(
      lines.reduce((sum, line) => sum + line.currentMonthly, 0),
      lines.reduce((sum, line) => sum + line.optimizedMonthly, 0),
    ),
    lines,
  };
}
