import { randomBytes, randomUUID } from "node:crypto";
import { estimateReport, type Workload } from "./cost-engine.ts";
import { modelIds, type Model, type ModelCatalog, type ModelId } from "./model-registry.ts";
import { baselinePricing, pricedCatalog, type ActivePricing } from "./pricing.ts";
import { reportOutcome } from "./report-outcome.ts";
import {
  leadFieldsSchema,
  publicReportSnapshotSchema,
  reportWorkloadsSchema,
  type LeadFields,
  type PublicReport,
  type PublicReportSnapshot,
  type ReportWorkloads,
} from "./report-schema.ts";
import {
  getReportRetentionSeconds,
  getServerStore,
  StoreUnavailable,
  type ServerStore,
} from "./server-store.ts";

export const REPORT_SCHEMA_VERSION = 1 as const;

export function createReportId() {
  return randomBytes(18).toString("base64url");
}

export function createIdempotencyKey() {
  return randomUUID().replaceAll("-", "");
}

function publicModel(model: {
  id: ModelId;
  label: string;
  provider: string;
  pricingSource: string;
  modelSource: string;
}): { id: ModelId; label: string; provider: string; pricingSource: string; modelSource: string } {
  return {
    id: model.id ?? "",
    label: model.label,
    provider: model.provider,
    pricingSource: model.pricingSource,
    modelSource: model.modelSource,
  };
}

function modelId(model: Model, catalog: ModelCatalog): ModelId {
  const id = modelIds.find((candidate) => catalog[candidate] === model);
  if (!id) throw new Error("Catalog model identity is unavailable.");
  return id;
}

function publicReport(report: ReturnType<typeof estimateReport>, catalog: ModelCatalog): PublicReport {
  return {
    currentMonthly: report.currentMonthly,
    optimizedMonthly: report.optimizedMonthly,
    monthlySavings: report.monthlySavings,
    currentAnnual: report.currentAnnual,
    optimizedAnnual: report.optimizedAnnual,
    annualSavings: report.annualSavings,
    lines: report.lines.map((line) => ({
      currentModel: publicModel({ id: modelId(line.currentModel, catalog), ...line.currentModel }),
      comparisonModel: publicModel({ id: modelId(line.comparisonModel, catalog), ...line.comparisonModel }),
      comparisonMode: line.comparisonMode,
      primaryMonthly: line.primaryMonthly,
      ...(line.selectedEvidence ? { selectedEvidence: line.selectedEvidence } : {}),
      ...(line.routingModel
        ? { routingModel: publicModel({ id: modelId(line.routingModel, catalog), ...line.routingModel }) }
        : {}),
      candidates: line.candidates.map(({ id, model, monthly, evidence }) => ({
        model: publicModel({ id, ...model }),
        monthly,
        monthlySavings: line.currentMonthly - monthly,
        quality: evidence.quality,
        tradeoff: evidence.tradeoff,
        evidenceSummary: evidence.summary,
        evidenceSource: evidence.source,
      })),
      currentMonthly: line.currentMonthly,
      optimizedMonthly: line.optimizedMonthly,
      monthlySavings: line.monthlySavings,
      currentAnnual: line.currentAnnual,
      optimizedAnnual: line.optimizedAnnual,
      annualSavings: line.annualSavings,
      modelSavings: line.modelSavings,
      batchSavings: line.batchSavings,
      cacheSavings: line.cacheSavings,
      routingSavings: line.routingSavings,
      committedSavings: line.committedSavings,
      notices: line.notices,
    })),
  };
}

export function buildReportSnapshot(
  workloads: unknown,
  reportId = createReportId(),
  calculatedAt = new Date(),
  pricing?: ActivePricing,
): PublicReportSnapshot {
  const validatedWorkloads = reportWorkloadsSchema.parse(workloads);
  const catalog = pricedCatalog(pricing?.prices);
  const report = estimateReport(validatedWorkloads as Workload[], catalog);
  return publicReportSnapshotSchema.parse({
    reportId,
    schemaVersion: REPORT_SCHEMA_VERSION,
    catalogChecked: (pricing ?? baselinePricing).checkedAt.slice(0, 10),
    ...(pricing ? { pricingVersion: pricing.version } : {}),
    calculatedAt: calculatedAt.toISOString(),
    workloads: validatedWorkloads,
    report: publicReport(report, catalog),
  });
}

export async function saveReportSnapshot(
  workloads: unknown,
  lead: unknown,
  idempotencyKey: string,
  dependencies: {
    store?: ServerStore;
    reportId?: string;
    calculatedAt?: Date;
    retentionSeconds?: number;
  } = {},
) {
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(idempotencyKey)) {
    throw new Error("Invalid report idempotency key.");
  }
  const validatedLead = leadFieldsSchema.parse(lead ?? {});
  const store = dependencies.store ?? getServerStore();
  if (validatedLead.priceAlert?.enabled && !store.getActivePricing) throw new StoreUnavailable();
  const save = async () => {
    const snapshot = buildReportSnapshot(workloads, dependencies.reportId, dependencies.calculatedAt, await store.getActivePricing?.());
    return store.putReportSnapshot(
      snapshot,
      { ...validatedLead, priceDropAlert: validatedLead.priceDropAlert === true && reportOutcome(snapshot.report.monthlySavings) === "price-drop" },
      idempotencyKey,
      dependencies.retentionSeconds ?? getReportRetentionSeconds(),
    );
  };
  try {
    return await save();
  } catch (error) {
    if (!(error instanceof StoreUnavailable) || error.diagnostics?.code !== "40001") throw error;
    return save();
  }
}

export async function readReportSnapshot(
  reportId: string,
  store?: ServerStore,
) {
  if (!/^[A-Za-z0-9_-]{24}$/.test(reportId)) return null;
  const snapshot = await (store ?? getServerStore()).getReportSnapshot(reportId);
  return snapshot ? publicReportSnapshotSchema.parse(snapshot) : null;
}

export function formatSavingsForOg(monthlySavings: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(monthlySavings);
}

export function createReportOgData(snapshot: PublicReportSnapshot) {
  const validated = publicReportSnapshotSchema.parse(snapshot);
  return {
    brand: "Meterline",
    savings: formatSavingsForOg(validated.report.monthlySavings),
    catalogChecked: validated.catalogChecked,
  } as const;
}

export type { LeadFields, ReportWorkloads };
