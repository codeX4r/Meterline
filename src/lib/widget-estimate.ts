import { z } from "zod";
import { maxRequests, tokenProblem } from "./cost-engine.ts";
import { modelIds, models, providers, qualityEvidence, type ModelId } from "./model-registry.ts";

export const widgetTasks = ["chat", "rag", "summarization", "classification", "code"] as const;
export type WidgetTask = typeof widgetTasks[number];

export const widgetInputSchema = z.object({
  currentModel: z.enum(modelIds),
  requests: z.number().int().min(1).max(maxRequests),
  inputTokens: z.number().int().min(1).max(1_050_000),
  outputTokens: z.number().int().min(0).max(1_050_000),
  task: z.enum(widgetTasks),
}).superRefine((input, context) => {
  const problem = tokenProblem(models[input.currentModel], input.inputTokens, input.outputTokens);
  if (problem) context.addIssue({ code: "custom", path: ["inputTokens"], message: problem });
});

export type WidgetInput = z.infer<typeof widgetInputSchema>;

function evidenceTask(task: WidgetTask) {
  return task === "classification" ? "extraction" : task;
}

export function estimateWidget(input: WidgetInput) {
  const current = models[input.currentModel];
  const inputMillions = input.requests * input.inputTokens / 1_000_000;
  const outputMillions = input.requests * input.outputTokens / 1_000_000;
  const monthly = (model: typeof current) => inputMillions * model.input + outputMillions * model.output;
  const currentMonthly = monthly(current);
  const task = evidenceTask(input.task);
  const candidates = modelIds.filter((id) => Boolean(qualityEvidence[id]?.[task as keyof typeof qualityEvidence[typeof id]]) &&
    !tokenProblem(models[id], input.inputTokens, input.outputTokens));
  const providerAlternatives = Object.keys(providers).map((provider) => {
    const options = candidates.filter((id) => models[id].provider === provider)
      .map((id) => ({ id, monthly: monthly(models[id]) }))
      .sort((a, b) => a.monthly - b.monthly || a.id.localeCompare(b.id));
    const option = options[0];
    return { provider, model: option ? { id: option.id as ModelId, label: models[option.id].label, monthly: option.monthly } : null };
  });
  const alternatives = candidates
    .filter((id) => id !== input.currentModel)
    .map((id) => ({ id, monthly: monthly(models[id]) }))
    .filter(({ monthly: candidateMonthly }) => candidateMonthly < currentMonthly)
    .sort((a, b) => a.monthly - b.monthly || a.id.localeCompare(b.id));
  const alternative = alternatives[0];
  return {
    currentMonthly,
    potentialSavings: alternative ? currentMonthly - alternative.monthly : 0,
    alternative: alternative ? { id: alternative.id as ModelId, label: models[alternative.id].label } : null,
    providerAlternatives,
  } as const;
}
