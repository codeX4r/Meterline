import { z } from "zod";
import { maxRequests, tokenProblem, type Workload } from "./cost-engine.ts";
import { modelIds, models } from "./model-registry.ts";
import { priceAlertPreferenceSchema } from "./price-alert-preference.ts";

export const workloadInputSchema = z
  .object({
    currentModel: z.enum(modelIds),
    comparisonMode: z.enum(["auto", "keep-current", "specific-model"]).default("auto"),
    comparisonModelId: z.enum(modelIds).optional(),
    comparisonModel: z.union([z.enum(modelIds), z.literal("auto")]).optional(),
    requests: z.number().int().min(1).max(maxRequests),
    inputTokens: z.number().int().min(1).max(1_050_000),
    outputTokens: z.number().int().min(0).max(1_050_000),
    task: z.enum(["chat", "extraction", "summarization", "code", "rag", "agentic"]),
    quality: z.enum(["frontier", "balanced", "economy"]),
    prefixPercent: z.number().min(0).max(100),
    cacheHitPercent: z.number().min(0).max(100),
    batchPercent: z.number().min(0).max(100),
    routingPercent: z.number().min(0).max(100),
    committed: z.boolean(),
  })
  .strict()
  .superRefine((workload, context) => {
    const currentProblem = tokenProblem(
      models[workload.currentModel],
      workload.inputTokens,
      workload.outputTokens,
    );
    if (currentProblem) {
      context.addIssue({ code: "custom", path: ["inputTokens"], message: currentProblem });
    }
    if (workload.comparisonMode === "specific-model") {
      if (!workload.comparisonModelId) {
        context.addIssue({ code: "custom", path: ["comparisonModelId"], message: "Choose a comparison model." });
        return;
      }
      if (workload.comparisonModelId === workload.currentModel) {
        context.addIssue({ code: "custom", path: ["comparisonModelId"], message: "Choose a different model from the current model." });
        return;
      }
      const comparisonProblem = tokenProblem(
        models[workload.comparisonModelId],
        workload.inputTokens,
        workload.outputTokens,
      );
      if (comparisonProblem) {
        context.addIssue({ code: "custom", path: ["comparisonModelId"], message: comparisonProblem });
      }
    }
  });

export const reportWorkloadsSchema = z.array(workloadInputSchema).min(1).max(50);

const publicModelSchema = z
  .object({
    id: z.enum(modelIds),
    label: z.string().min(1).max(120),
    provider: z.string().min(1).max(80),
    pricingSource: z.string().url(),
    modelSource: z.string().url().optional(),
  })
  .strict();

const publicCandidateSchema = z.object({
  model: publicModelSchema,
  monthly: z.number().finite(),
  monthlySavings: z.number().finite(),
  quality: z.enum(["frontier", "balanced", "economy"]),
  tradeoff: z.string().min(1).max(500),
  evidenceSummary: z.string().min(1).max(500),
  evidenceSource: z.string().url(),
}).strict();

const publicLineSchema = z
  .object({
    currentModel: publicModelSchema,
    comparisonModel: publicModelSchema,
    comparisonMode: z.enum(["auto", "keep-current", "specific-model"]).optional(),
    primaryMonthly: z.number().finite().optional(),
    selectedEvidence: z.object({
      quality: z.enum(["frontier", "balanced", "economy"]),
      summary: z.string().min(1).max(500),
      tradeoff: z.string().min(1).max(500),
      source: z.string().url(),
    }).strict().optional(),
    routingModel: publicModelSchema.optional(),
    candidates: z.array(publicCandidateSchema).max(3).optional(),
    currentMonthly: z.number().finite(),
    optimizedMonthly: z.number().finite(),
    monthlySavings: z.number().finite(),
    currentAnnual: z.number().finite(),
    optimizedAnnual: z.number().finite(),
    annualSavings: z.number().finite(),
    modelSavings: z.number().finite(),
    batchSavings: z.number().finite(),
    cacheSavings: z.number().finite(),
    routingSavings: z.number().finite(),
    committedSavings: z.number().finite(),
    notices: z.array(z.string().max(500)).max(20),
  })
  .strict();

export const publicReportSchema = z
  .object({
    currentMonthly: z.number().finite(),
    optimizedMonthly: z.number().finite(),
    monthlySavings: z.number().finite(),
    currentAnnual: z.number().finite(),
    optimizedAnnual: z.number().finite(),
    annualSavings: z.number().finite(),
    lines: z.array(publicLineSchema).min(1).max(50),
  })
  .strict();

export const publicReportSnapshotSchema = z
  .object({
    reportId: z.string().regex(/^[A-Za-z0-9_-]{24}$/),
    schemaVersion: z.literal(1),
    catalogChecked: z.iso.date(),
    pricingVersion: z.number().int().nonnegative().optional(),
    calculatedAt: z.string().datetime({ offset: true }),
    workloads: reportWorkloadsSchema,
    report: publicReportSchema,
  })
  .strict();

export const leadFieldsSchema = z
  .object({
    email: z.string().trim().email().max(254),
    company: z.string().trim().max(200).optional(),
    role: z.string().trim().max(120).optional(),
    spendBand: z
      .enum(["under-1k", "1k-10k", "10k-50k", "50k-plus", "prefer-not-to-say"])
      .optional(),
    priceDropAlert: z.boolean().optional(),
    priceAlert: z.union([z.strictObject({ enabled: z.literal(false) }), priceAlertPreferenceSchema]).optional(),
  })
  .strict();

export const reportSaveRequestSchema = z
  .object({
    workloads: reportWorkloadsSchema,
    lead: leadFieldsSchema,
    idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/),
  })
  .strict();

export type ReportWorkloads = z.infer<typeof reportWorkloadsSchema>;
export type LeadFields = z.infer<typeof leadFieldsSchema>;
export type PublicReport = z.infer<typeof publicReportSchema>;
export type PublicReportSnapshot = z.infer<typeof publicReportSnapshotSchema>;
export type ReportWorkload = Workload;
