import { models, modelIds, providers, type ModelId, type Provider } from "./model-registry.ts";

export const usageCsvSample = `provider,model,date,requests,input_tokens,output_tokens,cached_input_tokens,batch_requests
openai,gpt-5.4,2026-11-01,40000,36000000,7200000,18000000,8000
openai,gpt-5.4,2026-11-30,40000,36000000,7200000,18000000,8000
anthropic,claude-sonnet-5-5,2026-11-01,18000,12600000,4320000,0,0
anthropic,claude-sonnet-5-5,2026-11-30,18000,12600000,4320000,0,0`;

const maxBytes = 10 * 1024 * 1024;
const maxRows = 50_000;
const requestHeaders = ["requests", "request_count", "num_requests", "num_model_requests", "total_requests", "n_requests", "requests_count"];
const inputHeaders = ["input_tokens", "prompt_tokens", "input_token_count", "n_context_tokens_total", "input_tokens_total", "prompt_tokens_total"];
const outputHeaders = ["output_tokens", "completion_tokens", "output_token_count", "n_generated_tokens_total", "output_tokens_total", "completion_tokens_total"];
const modelHeaders = ["model", "model_id", "model_name"];

export type ImportField = "currentModel" | "requests" | "inputTokens" | "outputTokens";

export type ImportedUsage = {
  provider: Provider;
  modelId: ModelId;
  requests: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  periodStart: string | null;
  periodEnd: string | null;
  estimatedMonthly: boolean;
  needsReview: string[];
  importedFields: ImportField[];
};

export type UsageCsvResult = {
  fileName: string;
  providerLabel: string;
  rows: number;
  workloads: ImportedUsage[];
  periodLabel: string;
  warnings: string[];
};

function normalizeHeader(value: string) {
  return value.replace(/^\uFEFF/, "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const next = text[index + 1];
    if (quoted) {
      if (character === '"' && next === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"' && cell.length === 0) {
      quoted = true;
    } else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && next === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }
  if (quoted) throw new Error("The CSV has an unterminated quoted field.");
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((value) => value.trim() !== "")) rows.push(row);
  }
  return rows;
}

function numberValue(value: string | undefined, field: string): number | null {
  if (value === undefined || value.trim() === "") return null;
  const normalized = value.replace(/,/g, "").trim();
  const result = Number(normalized);
  if (!Number.isFinite(result) || result < 0 || !Number.isInteger(result)) {
    throw new Error(`${field} must be a non-negative whole number.`);
  }
  return result;
}

function firstValue(record: Record<string, string>, headers: string[]) {
  return headers.map((header) => record[header]).find((value) => value !== undefined);
}

function parseDate(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  const trimmed = value.trim();
  if (/^\d{10,13}$/.test(trimmed)) {
    const timestamp = Number(trimmed) * (trimmed.length === 10 ? 1000 : 1);
    const date = new Date(timestamp);
    return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
  }
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid date: ${trimmed}`);
  return date.toISOString().slice(0, 10);
}

function modelIdFor(raw: string, provider: Provider): ModelId {
  const candidate = raw.trim().replace(/^models\//i, "").toLowerCase();
  const exact = modelIds.find((id) => id.toLowerCase() === candidate);
  const byLabel = modelIds.find((id) => models[id].label.toLowerCase() === candidate);
  const match = exact ?? byLabel;
  if (!match || models[match].provider !== provider) {
    throw new Error(`Unsupported ${providers[provider]} model: ${raw.trim()}`);
  }
  return match;
}

function providerFor(value: string | undefined): Provider | null {
  const candidate = value?.trim().toLowerCase();
  if (!candidate) return null;
  if (candidate === "openai") return "openai";
  if (candidate === "anthropic" || candidate === "claude") return "anthropic";
  return null;
}

function catalogProviderForModel(value: string | undefined): Provider | null {
  const candidate = value?.trim().replace(/^models\//i, "").toLowerCase();
  if (!candidate) return null;
  const match = modelIds.find((id) => id.toLowerCase() === candidate || models[id].label.toLowerCase() === candidate);
  return match ? models[match].provider : null;
}

function detectProvider(headers: string[], records: Record<string, string>[]): Provider | null {
  const explicit = new Set(records.map((record) => providerFor(record.provider)).filter(Boolean));
  if (explicit.size === 1) return [...explicit][0] as Provider;
  if (explicit.size > 1) return null;
  if (records.some((record) => record.provider?.trim())) {
    throw new Error("The CSV mixes unsupported or multiple provider values.");
  }
  const catalogProviders = new Set(records.map((record) => catalogProviderForModel(firstValue(record, modelHeaders))).filter(Boolean));
  if (catalogProviders.size === 1) return [...catalogProviders][0] as Provider;
  if (headers.includes("cache_creation_input_tokens") || headers.includes("cache_read_input_tokens") || headers.includes("workspace_id")) return "anthropic";
  if (headers.includes("num_model_requests") || headers.includes("n_requests") || headers.includes("aggregation_timestamp") || headers.includes("organization_id") || headers.includes("project_id")) return "openai";
  throw new Error("Could not identify an OpenAI, Anthropic, or Meterline CSV schema.");
}

function daysBetween(start: string, end: string) {
  return Math.floor((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1;
}

function monthlyRequests(total: number | null, start: string | null, end: string | null): { value: number | null; estimated: boolean; warning?: string } {
  if (total === null) return { value: null, estimated: false, warning: "Request count was not present; enter it before calculating." };
  if (!start || !end) return { value: total, estimated: false, warning: "Reporting period was not present; confirm the monthly request count." };
  const startDate = new Date(`${start}T00:00:00Z`);
  const endDate = new Date(`${end}T00:00:00Z`);
  const days = daysBetween(start, end);
  const monthDays = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + 1, 0)).getUTCDate();
  const fullMonth = startDate.getUTCDate() === 1 && endDate.getUTCDate() === monthDays && start.slice(0, 7) === end.slice(0, 7);
  if (fullMonth) return { value: total, estimated: false };
  if (days <= 0) return { value: total, estimated: false, warning: "Reporting period is invalid; confirm the monthly request count." };
  return { value: Math.round((total / days) * 30.4375), estimated: true, warning: "Monthly requests were estimated from a partial reporting period." };
}

export function parseUsageCsv(text: string, fileName = "usage.csv"): UsageCsvResult {
  if (new TextEncoder().encode(text).byteLength > maxBytes) throw new Error("CSV files must be 10 MB or smaller.");
  const rows = parseCsvRows(text);
  if (rows.length < 2) throw new Error("The CSV is empty or has no data rows.");
  if (rows.length > maxRows + 1) throw new Error(`The CSV contains more than ${maxRows.toLocaleString()} data rows.`);
  const headers = rows[0].map(normalizeHeader);
  if (headers.some((header) => !header) || new Set(headers).size !== headers.length) throw new Error("The CSV must have unique, non-empty headers.");
  const missing = [modelHeaders[0], inputHeaders[0], outputHeaders[0]].filter((header) => !headers.some((candidate) => candidate === header || (header === "model" && modelHeaders.includes(candidate)) || (header === "input_tokens" && inputHeaders.includes(candidate)) || (header === "output_tokens" && outputHeaders.includes(candidate))));
  if (missing.length) throw new Error("The CSV needs model, input token, and output token columns.");
  const records = rows.slice(1).map((values) => {
    if (values.length > headers.length) throw new Error("The CSV contains a row with more values than its headers.");
    return Object.fromEntries(headers.map((header, index) => [header, values[index]?.trim() ?? ""]));
  });
  const detectedProvider = detectProvider(headers, records);
  const dateHeaders = ["date", "day", "start_date", "start_time", "timestamp", "aggregation_timestamp"];
  const endDateHeaders = ["end_date", "end_time"];
  const aggregates = new Map<string, { provider: Provider; modelId: ModelId; requests: number; input: number; output: number; requestPresent: boolean; inputPresent: boolean; outputPresent: boolean; dates: string[] }>();
  const seenRecords = new Set<string>();
  for (const record of records) {
    const recordFingerprint = JSON.stringify(record);
    if (seenRecords.has(recordFingerprint)) throw new Error("The CSV contains duplicate usage records; remove duplicates and try again.");
    seenRecords.add(recordFingerprint);
    const provider = providerFor(record.provider) ?? detectedProvider;
    if (!provider) throw new Error("Each mixed-provider row must identify OpenAI or Anthropic in the provider column.");
    const rawModel = firstValue(record, modelHeaders);
    if (!rawModel) throw new Error("Every data row must include a model.");
    const modelId = modelIdFor(rawModel, provider);
    const requests = numberValue(firstValue(record, requestHeaders), "Requests");
    const input = numberValue(firstValue(record, inputHeaders), "Input tokens");
    const output = numberValue(firstValue(record, outputHeaders), "Output tokens");
    const date = parseDate(firstValue(record, dateHeaders));
    const endDate = parseDate(firstValue(record, endDateHeaders));
    const key = `${provider}:${modelId}`;
    const aggregate = aggregates.get(key) ?? { provider, modelId, requests: 0, input: 0, output: 0, requestPresent: false, inputPresent: false, outputPresent: false, dates: [] };
    if (requests !== null) { aggregate.requests += requests; aggregate.requestPresent = true; }
    if (input !== null) { aggregate.input += input; aggregate.inputPresent = true; }
    if (output !== null) { aggregate.output += output; aggregate.outputPresent = true; }
    if (date) aggregate.dates.push(date);
    if (endDate) aggregate.dates.push(endDate);
    aggregates.set(key, aggregate);
  }
  const workloads: ImportedUsage[] = [];
  const warnings = new Set<string>();
  for (const aggregate of aggregates.values()) {
    const periodStart = aggregate.dates.length ? aggregate.dates.toSorted()[0] : null;
    const periodEnd = aggregate.dates.length ? aggregate.dates.toSorted().at(-1) ?? null : null;
    const monthly = monthlyRequests(aggregate.requestPresent ? aggregate.requests : null, periodStart, periodEnd);
    const needsReview = [monthly.warning].filter((warning): warning is string => Boolean(warning));
    if (monthly.warning) warnings.add(monthly.warning);
    const requests = monthly.value;
    if (requests === null || !aggregate.inputPresent || !aggregate.outputPresent) needsReview.push("Token or request totals need review before calculating.");
    const importedFields: ImportField[] = ["currentModel"];
    if (requests !== null) importedFields.push("requests");
    if (aggregate.inputPresent) importedFields.push("inputTokens");
    if (aggregate.outputPresent) importedFields.push("outputTokens");
    workloads.push({
      provider: aggregate.provider,
      modelId: aggregate.modelId,
      requests,
      inputTokens: requests && aggregate.inputPresent ? Math.round(aggregate.input / aggregate.requests) : null,
      outputTokens: requests && aggregate.outputPresent ? Math.round(aggregate.output / aggregate.requests) : null,
      periodStart,
      periodEnd,
      estimatedMonthly: monthly.estimated,
      needsReview,
      importedFields,
    });
  }
  const dates = workloads.flatMap((workload) => [workload.periodStart, workload.periodEnd]).filter((date): date is string => Boolean(date)).toSorted();
  const periodLabel = dates.length ? `${dates[0]}–${dates.at(-1)}` : "Reporting period not provided";
  const providerNames = [...new Set(workloads.map((workload) => providers[workload.provider]))];
  return { fileName, providerLabel: providerNames.join(" + "), rows: records.length, workloads, periodLabel, warnings: [...warnings] };
}
