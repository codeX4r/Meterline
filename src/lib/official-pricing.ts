import { billing, modelIds, models, providers, type ModelId, type Provider } from "./model-registry.ts";
import { verifiedPrice, type ModelPrice, type Prices } from "./pricing.ts";

function only<T>(values: T[]): T {
  if (values.length !== 1) throw new Error("Ambiguous or missing rate.");
  return values[0];
}

function decode(html: string) {
  return html.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (_, entity: string) => {
    if (entity[0] === "#") return String.fromCodePoint(entity[1] === "x" ? parseInt(entity.slice(2), 16) : Number(entity.slice(1)));
    return ({ amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " })[entity] ?? "";
  });
}

function plain(html: string) {
  return decode(html.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
}

// Read only the rows in provider-owned pricing tables. Missing headers or duplicate rows fail the provider.
function tables(html: string) {
  return [...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)].map(([, table]) =>
    [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(([, row]) =>
      [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, cell]) => cell),
    ),
  );
}

function sameCells(row: string[], expected: string[]) {
  return row.length === expected.length && row.every((cell, index) => plain(cell) === expected[index]);
}

function byLink(rows: string[][], path: string) {
  return only(rows.filter(([first]) => [...(first ?? "").matchAll(/href="([^"]+)"/g)].some(([, href]) => decode(href) === path)));
}

const usd = /^\$(\d+(?:\.\d+)?)$/;
function money(cell: string, format = usd) {
  const match = plain(cell ?? "").match(format);
  if (!match) throw new Error("Unexpected USD token rate format.");
  return Number(match[1]);
}

// Astro serializes arrays as [1, items] and primitive values as [0, value].
function astro(tuple: unknown): unknown {
  if (!Array.isArray(tuple) || tuple.length !== 2) throw new Error("Unexpected OpenAI pricing payload.");
  if (tuple[0] === 1 && Array.isArray(tuple[1])) return tuple[1].map(astro);
  if (tuple[0] === 0) return tuple[1];
  throw new Error("Unexpected OpenAI pricing value.");
}

function openai(html: string, ids: ModelId[]) {
  const tiers = [...html.matchAll(/<astro-island\b[^>]+?props="([^"]+)"[^>]*>/g)]
    .filter(([, props]) => props.startsWith("{&quot;tier&quot;:"))
    .map(([, props]) => JSON.parse(decode(props)) as { tier: unknown; rows: unknown });
  const rows = (tier: string) => astro(only(tiers.filter((entry) => astro(entry.tier) === tier)).rows) as unknown[][];
  const standard = rows("standard");
  const batch = rows("batch");
  return ids.map((id) => {
    const name = id === "gpt-5.4" ? "gpt-5.4 (<272K context length)" : id;
    const rateRow = (entries: unknown[][]) => only(entries.filter((entry) => entry[0] === name));
    const online = rateRow(standard);
    const bulk = rateRow(batch);
    const short = id.startsWith("gpt-6") || id === "gpt-5.4";
    if (online.length !== (short ? 5 : 4) || bulk.length !== online.length) throw new Error("Unexpected OpenAI pricing columns.");
    if (id === "gpt-5.4" && online[3] !== "-") throw new Error("Unexpected OpenAI cache write rate.");
    return {
      input: online[1], output: online.at(-1), cacheRead: online[2],
      cacheWrite: id.startsWith("gpt-6") ? online[3] : online[1],
      batchInput: bulk[1], batchOutput: bulk.at(-1),
    };
  });
}

function anthropic(html: string, ids: ModelId[]) {
  const all = tables(html);
  const standard = only(all.filter(([head]) => sameCells(head, ["Model", "Base tokens", "Prompt caching"])));
  const batch = only(all.filter(([head]) => sameCells(head, ["Model", "Batch tokens"])));
  if (!sameCells(standard[1], ["Name", "Input", "Output", "5m writes", "1h writes", "Hits and refreshes"]) ||
      !sameCells(batch[1], ["Name", "Input", "Output"])) throw new Error("Unexpected Claude pricing columns.");
  const rate = /^\$(\d+(?:\.\d+)?) \/ MTok(?:\s*for prompts up to 100,000 tokens)?$/;
  return ids.map((id) => {
    const path = new URL(models[id].modelSource).pathname;
    const online = byLink(standard, path);
    const bulk = byLink(batch, path);
    return {
      input: money(online[1], rate), output: money(online[2], rate),
      cacheWrite: money(online[3], rate), cacheRead: money(online[5], rate),
      batchInput: money(bulk[1], rate), batchOutput: money(bulk[2], rate),
    };
  });
}

function google(html: string, caching: string, ids: ModelId[], day: string) {
  const writeRates = [...decode(caching).matchAll(/^> Starting ([A-Z][a-z]+ \d{1,2}, \d{4}), cache writes on all Gemini 4 models cost (\d+(?:\.\d+)?)x your service tier's base input rate\./gm)];
  const [, date, multiplier] = only(writeRates);
  const starts = new Date(date + " UTC").toISOString().slice(0, 10);
  const writeMultiplier = Number(multiplier);
  if (!Number.isFinite(writeMultiplier) || writeMultiplier <= 0) throw new Error("Unexpected Gemini cache write multiplier.");
  const sections = decode(html).split(/^## /m);
  return ids.map((id) => {
    const section = only(sections.filter((value) => value.split("\n", 1)[0].endsWith("{#" + id + "}")));
    const tier = (name: string) => {
      const table = only([...section.matchAll(/^([A-Za-z]+)\r?\n\s*(<table>[\s\S]*?<\/table>)/gm)].filter(([, label]) => label === name));
      const rows = only(tables(table[2]));
      if (!sameCells(rows[0], ["Feature", "Free Tier", "Paid Tier, per 1M tokens in USD"])) throw new Error("Unexpected Gemini pricing units.");
      return (label: string) => only(rows.filter(([cell]) => plain(cell) === label))[2];
    };
    const standard = tier("Standard");
    const batch = tier("Batch");
    const inputRate = /^\$(\d+(?:\.\d+)?)(?: \(text \/ image \/ video \/ audio\))?$/;
    const cacheRate = /^\$(\d+(?:\.\d+)?)(?: Implicit caching only \(explicit caching is not supported\)\.|\s+\$\d+(?:\.\d+)? \/ 1,000,000 tokens per hour \(storage price\))?$/;
    const input = money(standard("Input price"), inputRate);
    return {
      input, output: money(standard("Output price (including thinking tokens)")),
      cacheRead: money(standard("Context caching price"), cacheRate),
      cacheWrite: id.startsWith("gemini-4-") && day >= starts ? input * writeMultiplier : input,
      batchInput: money(batch("Input price"), inputRate),
      batchOutput: money(batch("Output price (including thinking tokens)")),
    };
  });
}

function discount(text: string, pattern: RegExp) {
  const [, percent] = only([...text.matchAll(pattern)]);
  const multiplier = 1 - Number(percent) / 100;
  if (!(multiplier > 0 && multiplier <= 1)) throw new Error("Unexpected provider discount.");
  return multiplier;
}

function mistral(html: string, batch: string, ids: ModelId[]) {
  const rows = only(tables(html).filter(([head, ...body]) => sameCells(head, ["Model", "Input", "Cached input", "Output"]) &&
    body.some(([cell]) => cell.includes('href="/models/mistral-large-4-0"'))));
  const factor = discount(visibleText(batch),
    /Run asynchronous inference on large workloads at a (\d+(?:\.\d+)?)% discount:/g);
  const aliases: Partial<Record<ModelId, string>> = {
    "mistral-small-2603": "/models/mistral-small-4-0-26-03",
    "ministral-3b-2512": "/models/ministral-3-3b-25-12",
  };
  return ids.map((id) => {
    const [, inputCell, cacheCell, outputCell] = byLink(rows, aliases[id] ?? new URL(models[id].modelSource).pathname);
    const input = money(inputCell);
    const output = money(outputCell);
    if (models[id].cache.status !== "priced" && plain(cacheCell) !== "-") throw new Error("Unexpected Mistral cache availability.");
    return {
      input, output, batchInput: input * factor, batchOutput: output * factor,
      ...(models[id].cache.status === "priced" ? { cacheRead: money(cacheCell), cacheWrite: input } : {}),
    };
  });
}

function deepseek(html: string, ids: ModelId[]) {
  const rows = only(tables(html).filter(([head]) => plain(head[0]) === "MODEL"));
  const [, ...names] = rows[0].map((cell) => plain(cell.replace(/<sup\b[^>]*>[\s\S]*?<\/sup>/gi, "")));
  if (names.length !== ids.length) throw new Error("DeepSeek pricing model columns changed.");
  const rates = (label: string) => {
    const index = only(rows.flatMap((row, i) => row.some((cell) => plain(cell).replace(/\s/g, "") === label) && row.some((cell) => plain(cell) === "OFF-PEAK") ? [i] : []));
    const [tier, ...prices] = rows[index + 1] ?? [];
    if (plain(tier ?? "") !== "PEAK" || prices.length !== names.length) throw new Error("Missing DeepSeek peak rates.");
    return prices;
  };
  const read = rates("1MINPUTTOKENS(CACHEHIT)");
  const inputRates = rates("1MINPUTTOKENS(CACHEMISS)");
  const output = rates("1MOUTPUTTOKENS");
  return ids.map((id) => {
    const index = only(names.flatMap((name, i) => name === id ? [i] : []));
    const input = money(inputRates[index]);
    return { input, output: money(output[index]), cacheRead: money(read[index]), cacheWrite: input };
  });
}

function visibleText(html: string) {
  return plain(html.replace(/<script\b[\s\S]*?<\/script>/gi, ""));
}

function groq(html: string, batch: string, caching: string, ids: ModelId[]) {
  const priceTables = tables(html).filter(([head]) => plain(head[0]) === "MODEL ID" && plain(head[2]) === "PRICE PER 1M TOKENS");
  const supported = (doc: string) => only(tables(doc).filter(([head, ...body]) => sameCells(head, ["Model ID", "Model"]) &&
    body.some(([cell]) => plain(cell) === "openai/gpt-oss-120b")));
  const cacheModels = supported(caching);
  const batchModels = supported(batch);
  const batchFactor = discount(visibleText(batch), /Pricing is at a (\d+(?:\.\d+)?)% cost discount compared to /g);
  const cacheFactor = discount(visibleText(caching), /Prompt caching is provided at no additional cost\. There is a (\d+(?:\.\d+)?)% discount for cached input tokens\./g);
  return ids.map((id) => {
    const path = new URL(models[id].modelSource).pathname;
    const [, , priceCell] = byLink(priceTables.flat(), path);
    const rate = plain(priceCell).match(/^\$(\d+(?:\.\d+)?) input\s*\$(\d+(?:\.\d+)?) output$/);
    if (!rate) throw new Error("Unexpected Groq price format.");
    const [, base, generated] = rate;
    const input = Number(base);
    const output = Number(generated);
    const isListed = (rows: string[][]) => rows.some(([cell]) => plain(cell) === id);
    const cache = isListed(cacheModels);
    const bulk = isListed(batchModels);
    if (cache !== (models[id].cache.status === "priced") || bulk !== (models[id].batch.status === "priced")) {
      throw new Error("Unexpected Groq rate availability.");
    }
    return {
      input, output,
      ...(cache ? { cacheRead: input * cacheFactor, cacheWrite: input } : {}),
      ...(bulk ? { batchInput: input * batchFactor, batchOutput: output * batchFactor } : {}),
    };
  });
}

export const pricingProviders = Object.keys(providers) as Provider[];

export function providerSources(provider: Provider) {
  const source = billing[provider];
  switch (provider) {
    case "google": return [source.pricing, source.cache];
    case "mistral": return [source.pricing, source.batch];
    case "groq": return [source.pricing, source.batch, source.cache];
    default: return [source.pricing];
  }
}

export function parseProviderPricing(provider: Provider, documents: string[], day: string) {
  const [main, extra, third] = documents;
  const ids = modelIds.filter((id) => models[id].provider === provider);
  const parsed: unknown[] = {
    openai: () => openai(main, ids),
    anthropic: () => anthropic(main, ids),
    google: () => google(main, extra, ids, day),
    mistral: () => mistral(main, extra, ids),
    deepseek: () => deepseek(main, ids),
    groq: () => groq(main, extra, third, ids),
  }[provider]();
  return Object.fromEntries(ids.map((id, index) => [id, verifiedPrice(id, parsed[index])])) as Partial<Record<ModelId, ModelPrice>>;
}

async function officialDocument(url: string, request: typeof fetch) {
  const response = await request(url, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12_000) });
  if (!response.ok || !response.body) throw new Error("Official pricing fetch failed.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > 4_000_000) throw new Error("Official pricing document exceeded its size limit.");
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function checkOfficialPrices(previous: Prices, day: string, request = fetch) {
  const prices = { ...previous };
  const checks = await Promise.all(pricingProviders.map(async (provider) => {
    const sources = providerSources(provider);
    try {
      const documents = await Promise.all(sources.map((url) => officialDocument(url, request)));
      try {
        Object.assign(prices, parseProviderPricing(provider, documents, day));
        return { provider, sources, status: "verified" as const };
      } catch {
        return { provider, sources, status: "invalid" as const };
      }
    } catch {
      return { provider, sources, status: "unavailable" as const };
    }
  }));
  return { prices, checks };
}
