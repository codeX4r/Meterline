import { createHash, randomUUID } from "node:crypto";
import { allPrices, baselinePricing, type ActivePricing, type priceChanges } from "./pricing.ts";
import { reportPriceDependencies, type AlertDetails } from "./price-alert-logic.ts";
import type { checkOfficialPrices } from "./official-pricing.ts";
import {
  publicReportSnapshotSchema,
  type LeadFields,
  type PublicReportSnapshot,
} from "./report-schema.ts";

export const DEFAULT_REPORT_RETENTION_SECONDS = 90 * 24 * 60 * 60;

export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds?: number;
};

export type ServerStore = {
  getActivePricing?(): Promise<ActivePricing>;
  consumeRateLimit(
    key: string,
    windowMs: number,
    maxRequests: number,
  ): Promise<RateLimitResult>;
  reserveBudget(
    day: string,
    reservationUsd: number,
    dailyBudgetUsd: number,
    retentionSeconds: number,
  ): Promise<boolean>;
  reconcileBudget(
    day: string,
    reservedUsd: number,
    actualUsd: number,
  ): Promise<void>;
  putReportSnapshot(
    snapshot: PublicReportSnapshot,
    lead: LeadFields,
    idempotencyKey: string,
    retentionSeconds: number,
  ): Promise<PublicReportSnapshot>;
  getReportSnapshot(reportId: string): Promise<PublicReportSnapshot | null>;
  updateReportEmailStatus?(reportId: string, status: "sent" | "failed"): Promise<void>;
};

export class StoreUnavailable extends Error {
  readonly diagnostics: {
    service?: "supabase" | "redis";
    operation?: string;
    status?: number;
    code?: string;
  };

  constructor(diagnostics: StoreUnavailable["diagnostics"] = {}) {
    super("The shared Meterline store is unavailable.");
    this.name = "StoreUnavailable";
    this.diagnostics = diagnostics;
  }
}

export type StoreConfigurationStatus = {
  configured: boolean;
  developmentMemory: boolean;
  missing: string[];
};

function cents(value: number) {
  return Math.max(0, Math.round(value * 100));
}

function safeRetentionSeconds(value: number | undefined) {
  return Number.isInteger(value) && value && value > 0
    ? value
    : DEFAULT_REPORT_RETENTION_SECONDS;
}

function envNumber(name: string) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? value : undefined;
}

function dayKey(day: string) {
  return `meterline:budget:${day}`;
}

function hashKey(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function validateReportId(reportId: string) {
  return /^[A-Za-z0-9_-]{24}$/.test(reportId);
}

const RATE_LIMIT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
if count > tonumber(ARGV[2]) then return {0, ttl} end
return {1, ttl}
`;

const RESERVE_BUDGET_SCRIPT = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
local reservation = tonumber(ARGV[1])
local ceiling = tonumber(ARGV[2])
if current + reservation > ceiling then return 0 end
redis.call('INCRBY', KEYS[1], reservation)
redis.call('EXPIRE', KEYS[1], ARGV[3])
return 1
`;

const RECONCILE_BUDGET_SCRIPT = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
local nextValue = math.max(0, current + tonumber(ARGV[1]))
redis.call('SET', KEYS[1], nextValue, 'KEEPTTL')
return nextValue
`;

const PUT_REPORT_SCRIPT = `
local existing = redis.call('GET', KEYS[1])
if existing then return existing end
redis.call('SET', KEYS[2], ARGV[1], 'NX', 'EX', ARGV[4])
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[4])
if ARGV[3] ~= '' then redis.call('SET', KEYS[3], ARGV[3], 'EX', ARGV[4]) end
return ARGV[2]
`;

class UpstashRestStore implements ServerStore {
  private readonly url: string;
  private readonly token: string;

  constructor(
    url: string,
    token: string,
  ) {
    this.url = url;
    this.token = token;
  }

  private async command(command: string[]): Promise<unknown> {
    const diagnostics = { service: "redis" as const, operation: command[0] };
    let response: Response;
    try {
      response = await fetch(this.url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(command),
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      });
    } catch {
      throw new StoreUnavailable(diagnostics);
    }

    if (!response.ok) throw new StoreUnavailable({ ...diagnostics, status: response.status });
    let payload: { result?: unknown; error?: unknown };
    try {
      payload = (await response.json()) as { result?: unknown; error?: unknown };
    } catch {
      throw new StoreUnavailable(diagnostics);
    }
    if (payload.error !== undefined) throw new StoreUnavailable(diagnostics);
    return payload.result;
  }

  async lockPricing() {
    const key = "meterline:pricing-monitor:lock";
    const token = randomUUID();
    if (await this.command(["SET", key, token, "NX", "EX", "330"]) !== "OK") return null;
    return async () => {
      await this.command(["EVAL", "if redis.call('GET',KEYS[1]) == ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0", "1", key, token]);
    };
  }

  async consumeRateLimit(key: string, windowMs: number, maxRequests: number) {
    const result = (await this.command([
      "EVAL",
      RATE_LIMIT_SCRIPT,
      "1",
      `meterline:rate:${hashKey(key)}`,
      String(windowMs),
      String(maxRequests),
    ])) as [number, number];
    const retryAfterSeconds = Math.max(1, Math.ceil(Number(result?.[1] ?? 0) / 1_000));
    return result?.[0] === 1
      ? { allowed: true }
      : { allowed: false, retryAfterSeconds };
  }

  async reserveBudget(
    day: string,
    reservationUsd: number,
    dailyBudgetUsd: number,
    retentionSeconds: number,
  ) {
    const result = await this.command([
      "EVAL",
      RESERVE_BUDGET_SCRIPT,
      "1",
      dayKey(day),
      String(cents(reservationUsd)),
      String(cents(dailyBudgetUsd)),
      String(Math.max(retentionSeconds, 172_800)),
    ]);
    return result === 1;
  }

  async reconcileBudget(day: string, reservedUsd: number, actualUsd: number) {
    // The configured reservation is the safe upper bound when provider usage is
    // unavailable. Never increase the daily counter during reconciliation.
    const delta = Math.min(cents(actualUsd), cents(reservedUsd)) - cents(reservedUsd);
    if (delta === 0) return;
    await this.command([
      "EVAL",
      RECONCILE_BUDGET_SCRIPT,
      "1",
      dayKey(day),
      String(delta),
    ]);
  }

  async putReportSnapshot(
    snapshot: PublicReportSnapshot,
    lead: LeadFields,
    idempotencyKey: string,
    retentionSeconds: number,
  ) {
    const validated = publicReportSnapshotSchema.parse(snapshot);
    const reportKey = `meterline:report:${validated.reportId}`;
    const idempotencyRedisKey = `meterline:report-idempotency:${hashKey(idempotencyKey)}`;
    const leadJson = Object.keys(lead).length === 0 ? "" : JSON.stringify(lead);
    const result = await this.command([
      "EVAL",
      PUT_REPORT_SCRIPT,
      "3",
      idempotencyRedisKey,
      reportKey,
      `meterline:report-lead:${validated.reportId}`,
      JSON.stringify(validated),
      validated.reportId,
      leadJson,
      String(safeRetentionSeconds(retentionSeconds)),
    ]);
    if (typeof result !== "string") throw new StoreUnavailable();
    if (result === validated.reportId) return validated;
    const existing = await this.getReportSnapshot(result);
    if (!existing) throw new StoreUnavailable();
    return existing;
  }

  async getReportSnapshot(reportId: string) {
    if (!validateReportId(reportId)) return null;
    const value = await this.command(["GET", `meterline:report:${reportId}`]);
    if (typeof value !== "string") return null;
    let decoded: unknown;
    try {
      decoded = JSON.parse(value);
    } catch {
      return null;
    }
    const parsed = publicReportSnapshotSchema.safeParse(decoded);
    return parsed.success ? parsed.data : null;
  }
}

type ReportRow = {
  id: string;
  schema_version: 1;
  catalog_checked: string;
  calculated_at: string;
  workloads: unknown;
  report: unknown;
  pricing_version?: number;
};

type PricingRow = { version: number; checked_at: string; prices: unknown; changes: ReturnType<typeof priceChanges> };
type AlertState = "pending" | "sending" | "sent" | "uncertain";
export type PriceAlertRow = {
  report_id: string;
  pricing_version: number;
  details: AlertDetails;
  state: AlertState;
  first_attempt_at: string | null;
  provider: "resend" | "ses" | null;
  meterline_report_leads: { email: string };
};

class SupabaseReportStore {
  private readonly baseUrl: string;
  private readonly key: string;

  constructor(url: string, key: string) {
    this.baseUrl = `${url.replace(/\/$/, "")}/rest/v1`;
    this.key = key;
  }

  private async request(path: string, init: RequestInit = {}) {
    const diagnostics = {
      service: "supabase" as const,
      operation: `${init.method ?? "GET"} ${path.split("?")[0]}`,
    };
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers: {
          apikey: this.key,
          // Opaque sb_secret keys are API keys, not JWTs. Legacy service-role
          // JWTs still need the Authorization header for older gateways.
          ...(!this.key.startsWith("sb_") ? { Authorization: `Bearer ${this.key}` } : {}),
          "Content-Type": "application/json",
          ...(init.headers ?? {}),
        },
        cache: "no-store",
        signal: init.signal ?? AbortSignal.timeout(8_000),
      });
    } catch {
      throw new StoreUnavailable(diagnostics);
    }
    if (!response.ok) {
      // Keep only the provider's code. Error bodies can include row values,
      // credentials, or lead data and must never reach logs or the client.
      const body = await response.json().catch(() => null);
      const code = typeof body?.code === "string" && /^[A-Za-z0-9_]{1,32}$/.test(body.code)
        ? body.code
        : undefined;
      throw new StoreUnavailable({ ...diagnostics, status: response.status, code });
    }
    return response;
  }

  async putReportSnapshot(snapshot: PublicReportSnapshot, lead: LeadFields, idempotencyKey: string) {
    const validated = publicReportSnapshotSchema.parse(snapshot);
    if (validated.pricingVersion !== undefined) {
      const [saved] = await this.rpc<ReportRow[]>("save_priced_report", {
        p_snapshot: validated, p_lead: lead, p_key: idempotencyKey,
        p_dependencies: reportPriceDependencies(validated),
      });
      if (!saved) throw new StoreUnavailable();
      return this.toSnapshot(saved);
    }
    const inserted = await this.request("/meterline_reports?on_conflict=idempotency_key", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify({
        id: validated.reportId,
        idempotency_key: idempotencyKey,
        schema_version: validated.schemaVersion,
        catalog_checked: validated.catalogChecked,
        calculated_at: validated.calculatedAt,
        workloads: validated.workloads,
        report: validated.report,
      }),
    });
    let rows = (await inserted.json()) as ReportRow[];
    if (rows.length === 0) {
      const existing = await this.request(`/meterline_reports?select=id,schema_version,catalog_checked,calculated_at,workloads,report&idempotency_key=eq.${encodeURIComponent(idempotencyKey)}&limit=1`);
      rows = (await existing.json()) as ReportRow[];
    }
    const saved = rows[0];
    if (!saved) throw new StoreUnavailable();
    await this.request("/meterline_report_leads", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify({
        report_id: saved.id,
        email: lead.email ?? null,
        company: lead.company ?? null,
        role: lead.role ?? null,
        spend_band: lead.spendBand ?? null,
        price_drop_alert: lead.priceDropAlert === true,
        email_status: lead.email ? "pending" : "not_requested",
      }),
    });
    return this.toSnapshot(saved);
  }

  async getReportSnapshot(reportId: string) {
    if (!validateReportId(reportId)) return null;
    const response = await this.request(`/meterline_reports?id=eq.${encodeURIComponent(reportId)}&limit=1`);
    const rows = (await response.json()) as ReportRow[];
    return rows[0] ? this.toSnapshot(rows[0]) : null;
  }

  async updateReportEmailStatus(reportId: string, status: "sent" | "failed") {
    await this.request(`/meterline_report_leads?report_id=eq.${encodeURIComponent(reportId)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ email_status: status, emailed_at: status === "sent" ? new Date().toISOString() : null }),
    });
  }

  private async rpc<T>(name: string, body: Record<string, unknown>): Promise<T> {
    const response = await this.request("/rpc/meterline_" + name, { method: "POST", body: JSON.stringify(body) });
    return response.status === 204 ? undefined as T : response.json() as Promise<T>;
  }

  private async rows<T>(table: string, query: Record<string, string>): Promise<T[]> {
    const response = await this.request("/meterline_" + table + "?" + new URLSearchParams(query));
    return response.json() as Promise<T[]>;
  }

  private async update(table: string, filter: Record<string, string>, body: Record<string, unknown>) {
    await this.request("/meterline_" + table + "?" + new URLSearchParams(filter), {
      method: "PATCH", body: JSON.stringify(body),
    });
  }

  private toPricing(row: PricingRow): ActivePricing {
    return { version: row.version, checkedAt: row.checked_at, prices: allPrices(row.prices) };
  }

  async getActivePricing() {
    const [row] = await this.rows<PricingRow>("pricing_checks", {
      select: "version,checked_at,prices", prices: "not.is.null", order: "version.desc", limit: "1",
    });
    return row ? this.toPricing(row) : baselinePricing;
  }

  async hasPricingCheck(day: string) {
    const rows = await this.rows<PricingRow>("pricing_checks", { select: "version", day: "eq." + day, limit: "1" });
    return rows.length > 0;
  }

  async acceptPricing(startedAt: string, checkedAt: string, checks: Awaited<ReturnType<typeof checkOfficialPrices>>["checks"],
    prices: ActivePricing["prices"], changes: ReturnType<typeof priceChanges>) {
    await this.rpc("accept_pricing", {
      p_day: startedAt.slice(0, 10), p_checked_at: checkedAt, p_checks: checks,
      p_prices: Object.keys(changes).length ? prices : null, p_changes: changes,
    });
  }

  async pendingPricing() {
    const [row] = await this.rows<PricingRow>("pricing_checks", {
      prices: "not.is.null", processed_at: "is.null", order: "version.asc", limit: "1",
    });
    return row ? { pricing: this.toPricing(row), changes: row.changes } : null;
  }

  async legacyReports() {
    const rows = await this.rows<ReportRow>("reports", {
      select: "id,schema_version,catalog_checked,calculated_at,workloads,report,pricing_version",
      price_dependencies: "is.null", order: "id.asc", limit: "20",
    });
    return rows.map((row) => this.toSnapshot(row));
  }

  async indexLegacyReport(snapshot: PublicReportSnapshot) {
    await this.update("reports", { id: "eq." + snapshot.reportId, price_dependencies: "is.null" },
      { price_dependencies: reportPriceDependencies(snapshot) });
  }

  async affectedReports(version: number, keys: string[]) {
    const rows = await this.rows<ReportRow & {
      meterline_report_leads: { price_alert: LeadFields["priceAlert"]; price_drop_alert: boolean } | null;
    }>("reports", {
      select: "id,schema_version,catalog_checked,calculated_at,workloads,report,pricing_version,meterline_report_leads(price_alert,price_drop_alert)",
      pricing_version: "lt." + version,
      price_dependencies: "ov.{" + keys.map((key) => JSON.stringify(key)).join(",") + "}",
      order: "id.asc", limit: "20",
    });
    return rows.map((row) => ({ snapshot: this.toSnapshot(row), lead: row.meterline_report_leads }));
  }

  async refreshReport(snapshot: PublicReportSnapshot, previousVersion: number, alert: AlertDetails | null) {
    return this.rpc<boolean>("refresh_priced_report", {
      p_snapshot: snapshot, p_previous_version: previousVersion,
      p_dependencies: reportPriceDependencies(snapshot), p_alert: alert,
    });
  }

  async markPricingProcessed(version: number, now: string) {
    await this.update("pricing_checks", { version: "eq." + version }, { processed_at: now });
  }

  async pendingAlerts(startedAt: string) {
    return this.rows<PriceAlertRow>("price_alerts", {
      select: "report_id,pricing_version,details,state,first_attempt_at,provider,meterline_report_leads!inner(email)",
      state: "in.(pending,sending)", order: "attempted_at.asc.nullsfirst,pricing_version.asc,report_id.asc", limit: "20",
      or: "(attempted_at.is.null,attempted_at.lt." + startedAt + ")",
    });
  }

  async updateAlert(row: PriceAlertRow, update: Partial<Pick<PriceAlertRow, "provider" | "state" | "first_attempt_at">> &
    { attempted_at?: string; sent_at?: string }) {
    await this.update("price_alerts", {
      report_id: "eq." + row.report_id, pricing_version: "eq." + row.pricing_version,
    }, update);
  }

  private toSnapshot(row: ReportRow) {
    return publicReportSnapshotSchema.parse({
      reportId: row.id,
      schemaVersion: row.schema_version,
      catalogChecked: row.catalog_checked,
      ...(row.pricing_version === undefined ? {} : { pricingVersion: row.pricing_version }),
      calculatedAt: row.calculated_at,
      workloads: row.workloads,
      report: row.report,
    });
  }
}

class CompositeServerStore implements ServerStore {
  private readonly safety: UpstashRestStore;
  private readonly reports: SupabaseReportStore;

  constructor(safety: UpstashRestStore, reports: SupabaseReportStore) {
    this.safety = safety;
    this.reports = reports;
  }
  consumeRateLimit(...args: Parameters<ServerStore["consumeRateLimit"]>) { return this.safety.consumeRateLimit(...args); }
  reserveBudget(...args: Parameters<ServerStore["reserveBudget"]>) { return this.safety.reserveBudget(...args); }
  reconcileBudget(...args: Parameters<ServerStore["reconcileBudget"]>) { return this.safety.reconcileBudget(...args); }
  putReportSnapshot(snapshot: PublicReportSnapshot, lead: LeadFields, idempotencyKey: string, retentionSeconds: number) { void retentionSeconds; return this.reports.putReportSnapshot(snapshot, lead, idempotencyKey); }
  getReportSnapshot(reportId: string) { return this.reports.getReportSnapshot(reportId); }
  updateReportEmailStatus(reportId: string, status: "sent" | "failed") { return this.reports.updateReportEmailStatus(reportId, status); }
}

export function getPricingStores() {
  if (getStoreConfigurationStatus().developmentMemory) return null;
  const redisUrl = process.env.METERLINE_REDIS_REST_URL?.trim();
  const redisToken = process.env.METERLINE_REDIS_REST_TOKEN?.trim();
  const supabaseUrl = process.env.METERLINE_SUPABASE_URL?.trim();
  const supabaseKey = process.env.METERLINE_SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!process.env.CRON_SECRET || !redisUrl || !redisToken || !supabaseUrl || !supabaseKey) return null;
  return { redis: new UpstashRestStore(redisUrl, redisToken), reports: new SupabaseReportStore(supabaseUrl, supabaseKey) };
}

export function getServerStore(): ServerStore {
  const status = getStoreConfigurationStatus();
  if (!status.configured) throw new StoreUnavailable();
  if (status.developmentMemory) {
    const developmentGlobal = globalThis as typeof globalThis & {
      __meterlineDevelopmentStore?: ServerStore;
    };
    developmentGlobal.__meterlineDevelopmentStore ??= createMemoryStoreForTests();
    return developmentGlobal.__meterlineDevelopmentStore;
  }
  const redisUrl = process.env.METERLINE_REDIS_REST_URL!.trim();
  const redisToken = process.env.METERLINE_REDIS_REST_TOKEN!.trim();
  const supabaseUrl = process.env.METERLINE_SUPABASE_URL?.trim();
  const supabaseKey = process.env.METERLINE_SUPABASE_SERVICE_ROLE_KEY?.trim();
  const redisStore = new UpstashRestStore(redisUrl, redisToken);
  // Upstash is the complete default store. Supabase remains optional for
  // deployments that already provisioned the alternate report adapter.
  if (!supabaseUrl || !supabaseKey) return redisStore;
  const reports = new SupabaseReportStore(supabaseUrl, supabaseKey);
  const store: ServerStore = new CompositeServerStore(redisStore, reports);
  if (process.env.CRON_SECRET) store.getActivePricing = () => reports.getActivePricing();
  return store;
}

export function getStoreConfigurationStatus(): StoreConfigurationStatus {
  const url = process.env.METERLINE_REDIS_REST_URL?.trim();
  const token = process.env.METERLINE_REDIS_REST_TOKEN?.trim();
  const supabaseUrl = process.env.METERLINE_SUPABASE_URL?.trim();
  const supabaseKey = process.env.METERLINE_SUPABASE_SERVICE_ROLE_KEY?.trim();
  const developmentMemory =
    process.env.NODE_ENV !== "production" &&
    process.env.METERLINE_DEV_STORAGE === "memory";
  if (developmentMemory) {
    return { configured: true, developmentMemory: true, missing: [] };
  }
  const missing = [
    !url ? "METERLINE_REDIS_REST_URL" : undefined,
    !token ? "METERLINE_REDIS_REST_TOKEN" : undefined,
    supabaseKey && !supabaseUrl ? "METERLINE_SUPABASE_URL" : undefined,
    supabaseUrl && !supabaseKey ? "METERLINE_SUPABASE_SERVICE_ROLE_KEY" : undefined,
  ].filter((name): name is string => Boolean(name));
  return { configured: missing.length === 0, developmentMemory: false, missing };
}

export function getReportRetentionSeconds() {
  return safeRetentionSeconds(envNumber("METERLINE_REPORT_RETENTION_SECONDS"));
}

/** Deterministic adapter for tests and the explicit local development mock. */
export function createMemoryStoreForTests(): ServerStore {
  const rate = new Map<string, { startedAt: number; count: number }>();
  const budget = new Map<string, number>();
  const reports = new Map<string, PublicReportSnapshot>();
  const idempotency = new Map<string, string>();
  return {
    async consumeRateLimit(key, windowMs, maxRequests) {
      const now = Date.now();
      const current = rate.get(key);
      if (!current || now - current.startedAt >= windowMs) {
        rate.set(key, { startedAt: now, count: 1 });
        return { allowed: true };
      }
      if (current.count >= maxRequests) {
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil((windowMs - (now - current.startedAt)) / 1_000)),
        };
      }
      current.count += 1;
      return { allowed: true };
    },
    async reserveBudget(day, reservationUsd, dailyBudgetUsd) {
      const current = budget.get(day) ?? 0;
      if (current + reservationUsd > dailyBudgetUsd) return false;
      budget.set(day, current + reservationUsd);
      return true;
    },
    async reconcileBudget(day, reservedUsd, actualUsd) {
      const current = budget.get(day) ?? 0;
      budget.set(day, Math.max(0, current - reservedUsd + Math.min(actualUsd, reservedUsd)));
    },
    async putReportSnapshot(snapshot, lead, idempotencyKey) {
      void lead;
      const validated = publicReportSnapshotSchema.parse(snapshot);
      const existingId = idempotency.get(idempotencyKey);
      if (existingId) return reports.get(existingId) ?? validated;
      const existing = reports.get(validated.reportId);
      if (existing) return existing;
      reports.set(validated.reportId, validated);
      idempotency.set(idempotencyKey, validated.reportId);
      return validated;
    },
    async getReportSnapshot(reportId) {
      return reports.get(reportId) ?? null;
    },
  };
}

