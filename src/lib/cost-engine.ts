export const models = {
  "gpt-5.4": {
    label: "GPT-5.4",
    input: 2.5,
    cachedInput: 0.25,
    output: 15,
    source: "https://developers.openai.com/api/docs/models/gpt-5.4",
  },
  "gpt-5.4-mini": {
    label: "GPT-5.4 mini",
    input: 0.75,
    cachedInput: 0.075,
    output: 4.5,
    source: "https://developers.openai.com/api/docs/models/gpt-5.4-mini",
  },
} as const;

export type ModelId = keyof typeof models;
export const modelIds = Object.keys(models) as ModelId[];
export const maxInputTokens = 272_000;
export const maxOutputTokens = 128_000;
export const batchMultiplier = 0.5;
export const batchSource = "https://developers.openai.com/api/docs/guides/batch";

type Workload = {
  currentModel: ModelId;
  comparisonModel: ModelId;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  cachedPercent: number;
  batchPercent: number;
};

export function estimateSavings(workload: Workload) {
  const current = models[workload.currentModel];
  const comparison = models[workload.comparisonModel];
  const input = (workload.requests * workload.inputTokens) / 1_000_000;
  const output = (workload.requests * workload.outputTokens) / 1_000_000;
  const currentMonthly = input * current.input + output * current.output;
  const comparisonMonthly = input * comparison.input + output * comparison.output;
  const batchShare = workload.batchPercent / 100;
  const cachedShare = workload.cachedPercent / 100;

  // Price batch traffic at batch rates. Apply cache savings only to online traffic.
  const batchSavings = comparisonMonthly * batchShare * (1 - batchMultiplier);
  const cacheSavings =
    input * (1 - batchShare) * cachedShare * (comparison.input - comparison.cachedInput);
  const optimizedMonthly = comparisonMonthly - batchSavings - cacheSavings;
  const monthlySavings = currentMonthly - optimizedMonthly;

  return {
    currentMonthly,
    optimizedMonthly,
    monthlySavings,
    annualSavings: monthlySavings * 12,
    modelSavings: currentMonthly - comparisonMonthly,
    batchSavings,
    cacheSavings,
    currentModel: current,
    comparisonModel: comparison,
  };
}
