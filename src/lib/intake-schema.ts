import { z } from "zod";
import { maxRequests, tokenProblem } from "./cost-engine.ts";
import { modelIds, models } from "./model-registry.ts";

export const intakeTasks = [
  "chat",
  "extraction",
  "summarization",
  "code",
  "rag",
  "agentic",
] as const;

export const intakeQualities = ["frontier", "balanced", "economy"] as const;

export const inferredFieldNames = [
  "currentModel",
  "comparisonModel",
  "requests",
  "inputTokens",
  "outputTokens",
  "task",
  "quality",
  "prefixPercent",
  "cacheHitPercent",
  "batchPercent",
  "routingPercent",
  "committed",
] as const;

export type InferredField = (typeof inferredFieldNames)[number];

const nullableModelId = z.union([z.enum(modelIds), z.null()]);
const nullableComparisonModel = z.union([
  z.enum(modelIds),
  z.literal("auto"),
  z.literal("keep-current"),
  z.null(),
]);

const nullableInteger = (minimum: number, maximum: number) =>
  z.union([z.number().int().min(minimum).max(maximum), z.null()]);

const nullablePercent = z.union([z.number().min(0).max(100), z.null()]);

export const intakeWorkloadSchema = z
  .object({
    currentModel: nullableModelId,
    comparisonModel: nullableComparisonModel,
    requests: nullableInteger(0, maxRequests),
    inputTokens: nullableInteger(0, 1_050_000),
    outputTokens: nullableInteger(0, 1_050_000),
    task: z.union([z.enum(intakeTasks), z.null()]),
    quality: z.union([z.enum(intakeQualities), z.null()]),
    prefixPercent: nullablePercent,
    cacheHitPercent: nullablePercent,
    batchPercent: nullablePercent,
    routingPercent: nullablePercent,
    committed: z.union([z.boolean(), z.null()]),
    inferredFields: z.array(z.enum(inferredFieldNames)).max(inferredFieldNames.length),
  })
  .strict()
  .superRefine((line, context) => {
    for (const field of line.inferredFields) {
      if (line[field] === null) {
        context.addIssue({
          code: "custom",
          path: [field],
          message: "An inferred field must have a value.",
        });
      }
    }

    if (
      line.currentModel &&
      line.inputTokens !== null &&
      line.outputTokens !== null
    ) {
      const problem = tokenProblem(
        models[line.currentModel],
        line.inputTokens,
        line.outputTokens,
      );
      if (problem) {
        context.addIssue({
          code: "custom",
          path: ["inputTokens"],
          message: problem,
        });
      }
    }

    if (
      line.comparisonModel &&
      line.comparisonModel !== "auto" &&
      line.comparisonModel !== "keep-current" &&
      line.inputTokens !== null &&
      line.outputTokens !== null
    ) {
      const problem = tokenProblem(
        models[line.comparisonModel],
        line.inputTokens,
        line.outputTokens,
      );
      if (problem) {
        context.addIssue({
          code: "custom",
          path: ["comparisonModel"],
          message: problem,
        });
      }
    }
  });

export const intakeOutputSchema = z
  .object({
    workloads: z.array(intakeWorkloadSchema).max(10),
  })
  .strict();

export type IntakeOutput = z.infer<typeof intakeOutputSchema>;
export type IntakeWorkload = IntakeOutput["workloads"][number];

export const intakeFieldLabels: Record<InferredField, string> = {
  currentModel: "current model",
  comparisonModel: "comparison model",
  requests: "monthly requests",
  inputTokens: "input tokens",
  outputTokens: "output tokens",
  task: "task type",
  quality: "quality requirement",
  prefixPercent: "repeated prefix share",
  cacheHitPercent: "cache-hit share",
  batchPercent: "batch-eligible share",
  routingPercent: "routing share",
  committed: "commitment setting",
};

