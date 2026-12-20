export type Task = "chat" | "extraction" | "summarization" | "code" | "rag" | "agentic";
export type Quality = "frontier" | "balanced" | "economy";

export const providers = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google Gemini",
  mistral: "Mistral",
  deepseek: "DeepSeek",
  groq: "Groq",
} as const;

export type Provider = keyof typeof providers;

type Unpriced = { status: "unsupported" | "unknown"; source: string; reason: string };
type Batch = Unpriced | { status: "priced"; input: number; output: number; source: string };
type Cache = Unpriced | {
  status: "priced";
  read: number;
  write: number;
  minPrefix: number | null;
  uncachedTail?: number;
  source: string;
};

export type Model = {
  label: string;
  provider: Provider;
  size: "flagship" | "mid" | "small";
  input: number;
  output: number;
  context: number;
  maxInput?: number;
  maxOutput: number | null;
  maxPricedInput?: number;
  pricingSource: string;
  modelSource: string;
  cache: Cache;
  batch: Batch;
};

export const catalogChecked = "2026-12-17";

export const billing = {
  openai: {
    pricing: "https://developers.openai.com/api/docs/pricing",
    cache: "https://developers.openai.com/api/docs/guides/prompt-caching",
    batch: "https://developers.openai.com/api/docs/guides/batch",
  },
  anthropic: {
    pricing: "https://platform.claude.com/docs/en/about-claude/pricing",
    cache: "https://platform.claude.com/docs/en/build-with-claude/prompt-caching",
    batch: "https://platform.claude.com/docs/en/about-claude/pricing#batch-processing-pricing",
  },
  google: {
    pricing: "https://aistudio.google.com/docs/pricing",
    cache: "https://aistudio.google.com/docs/caching",
    batch: "https://aistudio.google.com/docs/batch-api",
  },
  mistral: {
    pricing: "https://docs.mistral.ai/inference/pricing",
    cache: "https://docs.mistral.ai/inference/conversations/advanced/prompt-caching",
    batch: "https://docs.mistral.ai/inference/batch-processing",
  },
  deepseek: {
    pricing: "https://api-docs.deepseek.com/quick_start/pricing/",
    cache: "https://api-docs.deepseek.com/guides/kv_cache",
    batch: "https://api-docs.deepseek.com/quick_start/pricing/",
  },
  groq: {
    pricing: "https://console.groq.com/docs/models",
    cache: "https://console.groq.com/docs/prompt-caching",
    batch: "https://console.groq.com/docs/batch",
  },
};

function pricedModel(
  provider: Provider,
  details: Pick<Model, "label" | "size" | "modelSource" | "context" | "maxOutput" | "maxInput" | "maxPricedInput">,
  input: number,
  output: number,
  cacheRead: number,
  minPrefix: number | null,
  cacheWrite = input,
): Model {
  const source = billing[provider];
  return {
    provider,
    ...details,
    input,
    output,
    pricingSource: source.pricing,
    cache: { status: "priced", read: cacheRead, write: cacheWrite, minPrefix, source: source.cache },
    batch: { status: "priced", input: input / 2, output: output / 2, source: source.batch },
  };
}

function openai(id: string, label: string, size: Model["size"], input: number, output: number, read: number, write = input, context = 1_050_000) {
  return pricedModel("openai", {
    label, size, context, maxOutput: 128_000, maxPricedInput: 272_000,
    modelSource: `https://developers.openai.com/api/docs/models/${id}`,
  }, input, output, read, id.startsWith("gpt-5.") ? null : 1024, write);
}

function claude(id: string, label: string, size: Model["size"], input: number, output: number, read: number, maxPricedInput?: number) {
  return pricedModel("anthropic", {
    label, size, context: 1_000_000, maxOutput: 128_000, maxPricedInput,
    modelSource: `https://platform.claude.com/docs/en/models/${id}/overview`,
  }, input, output, read, 512, input * 1.25);
}

function gemini(id: string, label: string, size: Model["size"], input: number, output: number, read: number) {
  const model = pricedModel("google", {
    label, size, context: 1_048_576, maxOutput: 65_536,
    modelSource: `https://aistudio.google.com/docs/models/${id}`,
  }, input, output, read, 4096);
  return id.startsWith("gemini-4") && model.cache.status === "priced"
    ? { ...model, cache: { ...model.cache, uncachedTail: 2050 } }
    : model;
}

function mistral(id: string, label: string, size: Model["size"], context: number, input: number, output: number, read: number | null): Model {
  const model = pricedModel("mistral", {
    label, size, context, maxOutput: null,
    modelSource: `https://docs.mistral.ai/models/${id}`,
  }, input, output, read ?? input, null);
  return read === null ? {
    ...model,
    cache: { status: "unknown", source: billing.mistral.pricing, reason: "Current Mistral pricing does not confirm a cache-read rate for this model." },
  } : model;
}

function deepseek(label: string, size: Model["size"], input: number, output: number, read: number): Model {
  return {
    ...pricedModel("deepseek", { label, size, context: 1_000_000, maxOutput: 384_000, modelSource: billing.deepseek.pricing },
      input, output, read, null),
    batch: { status: "unknown", reason: "DeepSeek does not publish a verified direct batch token rate in the checked catalog.", source: billing.deepseek.batch },
  };
}

function groq(id: string, label: string, size: Model["size"], input: number, output: number) {
  return pricedModel("groq", {
    label, size, context: 131_072, maxOutput: 65_536, modelSource: `https://console.groq.com/docs/model/${id}`,
  }, input, output, input / 2, 1024);
}

export const models = {
  "gpt-5.4": openai("gpt-5.4", "GPT-5.4", "flagship", 2.5, 15, 0.25),
  "gpt-5.4-mini": openai("gpt-5.4-mini", "GPT-5.4 mini", "mid", 0.75, 4.5, 0.075, 0.75, 400_000),
  "gpt-6.3-astra": openai("gpt-6.3-astra", "GPT-6.3 Astra", "flagship", 8, 40, 0.4, 10),
  "gpt-6.2-sol": openai("gpt-6.2-sol", "GPT-6.2 Sol", "mid", 2, 10, 0.1, 2.5),
  "gpt-6-luna": openai("gpt-6-luna", "GPT-6 Luna", "small", 0.1, 0.5, 0.01, 0.125),
  "claude-fable-5-2": claude("fable-5-2", "Claude Fable 5.2", "flagship", 8, 40, 0.2),
  "claude-opus-5-5": claude("opus-5-5", "Claude Opus 5.5", "flagship", 4, 20, 0.2),
  "claude-sonnet-5-5": claude("sonnet-5-5", "Claude Sonnet 5.5", "mid", 2, 10, 0.1),
  "claude-haiku-5-5": claude("haiku-5-5", "Claude Haiku 5.5", "small", 0.1, 0.5, 0.01, 100_000),
  "gemini-4-carbon": gemini("gemini-4-carbon", "Gemini 4 Carbon", "flagship", 4, 20, 0.2),
  "gemini-4-neon": gemini("gemini-4-neon", "Gemini 4 Neon", "mid", 3, 15, 0.15),
  "gemini-4-hydrogen": gemini("gemini-4-hydrogen", "Gemini 4 Hydrogen", "small", 1.5, 7.5, 0.075),
  "gemini-3.5-flash-lite": gemini("gemini-3.5-flash-lite", "Gemini 3.5 Flash-Lite", "small", 0.3, 2.5, 0.03),
  "mistral-large-4-0": mistral("mistral-large-4-0", "Mistral Large 4", "flagship", 1_000_000, 0.7, 2.1, 0.07),
  "mistral-small-2603": mistral("mistral-small-4-0-26-03", "Mistral Small 4", "mid", 256_000, 0.15, 0.6, null),
  "ministral-3b-2512": mistral("ministral-3b-latest", "Ministral 3 3B", "small", 256_000, 0.1, 0.1, null),
  "deepseek-v4-pro": deepseek("DeepSeek V4 Pro", "flagship", 1.32, 3.96, 0.044),
  "deepseek-flash": deepseek("DeepSeek V4.1 Flash", "small", 0.3, 1.2, 0.006),
  "openai/gpt-oss-120b": groq("openai/gpt-oss-120b", "GPT-OSS 120B", "flagship", 0.33, 0.71),
  "openai/gpt-oss-20b": groq("openai/gpt-oss-20b", "GPT-OSS 20B", "small", 0.17, 0.36),
  "qwen/qwen3.8-27b": {
    label: "Qwen 3.8 27B (preview)",
    provider: "groq",
    size: "mid",
    input: 0.8,
    output: 4,
    context: 131_072,
    maxOutput: 16_384,
    pricingSource: billing.groq.pricing,
    modelSource: "https://console.groq.com/docs/model/qwen/qwen3.8-27b",
    cache: { status: "unsupported", source: billing.groq.cache, reason: "Groq excludes Qwen 3.8 27B from its supported cache models." },
    batch: { status: "unknown", source: billing.groq.batch, reason: "Groq does not list Qwen 3.8 27B in its public batch pricing table." },
  } satisfies Model,
} as const;

export type ModelId = keyof typeof models;
export const modelIds = Object.keys(models) as ModelId[];
export type ModelCatalog = Record<ModelId, Model>;

type Evidence = { quality: Quality; summary: string; tradeoff: string; source: string };
const openaiBenchmarks = "https://openai.com/index/introducing-gpt-5-4-mini-and-nano/";
const openaiSelection = "https://developers.openai.com/api/docs/guides/model-selection";

export const qualityEvidence: Partial<Record<ModelId, Partial<Record<Task, Evidence>>>> = {
  "gpt-5.4": {
    code: { quality: "balanced", summary: "57.7% SWE-Bench Pro Public at xhigh in the GPT-5.4 comparison. An older baseline for repository edits.", tradeoff: "This evidence measures SWE-Bench Pro Public at xhigh; check performance on your own repository.", source: openaiBenchmarks },
    agentic: { quality: "balanced", summary: "54.6% Toolathlon at xhigh. Validate against your own tools and sequences.", tradeoff: "This evidence measures Toolathlon at xhigh; validate your own tool sequences.", source: openaiBenchmarks },
  },
  "gpt-5.4-mini": {
    code: { quality: "balanced", summary: "54.4% SWE-Bench Pro Public at xhigh. A candidate for scoped repository edits.", tradeoff: "54.4% on SWE-Bench Pro Public at xhigh versus GPT-5.4's 57.7% in the cited comparison.", source: openaiBenchmarks },
    agentic: { quality: "economy", summary: "42.9% Toolathlon at xhigh. Consider it for bounded substeps.", tradeoff: "42.9% on Toolathlon at xhigh versus GPT-5.4's 54.6% in the cited comparison.", source: openaiBenchmarks },
  },
  "gpt-6.3-astra": {
    code: { quality: "frontier", summary: "OpenAI positions Astra for cross-service debugging and harder coding tasks.", tradeoff: "The cited source is task guidance; validate cost and fit on your own coding workload.", source: openaiSelection },
  },
  "gpt-6.2-sol": {
    code: { quality: "balanced", summary: "OpenAI’s model guide positions Sol for writing and testing code in everyday workflows.", tradeoff: "The cited source is task guidance for everyday coding; validate fit on your own repository.", source: openaiSelection },
  },
  "gpt-6-luna": {
    extraction: { quality: "economy", summary: "OpenAI lists routine field extraction among Luna’s focused tasks.", tradeoff: "The cited guidance covers routine field extraction; validate your own extraction formats.", source: openaiSelection },
  },
  "claude-haiku-5-5": {
    extraction: { quality: "economy", summary: "Anthropic positions Haiku for high-volume classification and extraction.", tradeoff: "The cited guidance covers classification and extraction; validate your own extraction formats.", source: models["claude-haiku-5-5"].modelSource },
  },
};
