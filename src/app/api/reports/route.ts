import { z } from "zod";
import { getEmailConfigurationStatus, priceAlertOrigin, sendReportEmail } from "@/lib/email-service";
import { saveReportSnapshot } from "@/lib/report-service";
import {
  reportSaveRequestSchema,
} from "@/lib/report-schema";
import {
  getReportRetentionSeconds,
  getPricingStores,
  getServerStore,
  StoreUnavailable,
} from "@/lib/server-store";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 64_000;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1_000;
const RATE_LIMIT_MAX_REQUESTS = 5;

function previewPriceAlerts() {
  return process.env.NODE_ENV === "development" && process.env.METERLINE_DEV_PRICE_ALERT_PREVIEW === "true";
}

function jsonResponse(body: unknown, status: number, headers: Record<string, string> = {}) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

export async function GET() {
  if (previewPriceAlerts()) return jsonResponse({ pricing: null, alertsAvailable: true, alertsPreview: true }, 200);
  const stores = getPricingStores();
  if (!stores) return jsonResponse({ pricing: null, alertsAvailable: false }, 200);
  try {
    return jsonResponse({
      pricing: await stores.reports.getActivePricing(),
      alertsAvailable: !!priceAlertOrigin() && getEmailConfigurationStatus().configured,
    }, 200);
  } catch {
    return jsonResponse({ error: { code: "PRICING_UNAVAILABLE" } }, 503);
  }
}

export async function POST(request: Request) {
  if (previewPriceAlerts()) {
    return jsonResponse({ error: { code: "PREVIEW_ONLY", message: "Report saving is disabled in the local price alert preview." } }, 503);
  }
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: { code: "INPUT_TOO_LARGE", message: "The report payload is too large." } }, 413);
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return jsonResponse({ error: { code: "INVALID_REQUEST", message: "Read the report payload and try again." } }, 400);
  }
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: { code: "INPUT_TOO_LARGE", message: "The report payload is too large." } }, 413);
  }

  let parsed: z.infer<typeof reportSaveRequestSchema>;
  try {
    parsed = reportSaveRequestSchema.parse(JSON.parse(raw));
  } catch {
    return jsonResponse({ error: { code: "INVALID_REQUEST", message: "The report payload is invalid." } }, 400);
  }

  try {
    const store = getServerStore();
    // Hosting must overwrite these proxy headers, as for /api/intake.
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      || request.headers.get("x-real-ip")?.trim()
      || "unknown";
    const rate = await store.consumeRateLimit(
      `reports:${ip}`,
      RATE_LIMIT_WINDOW_MS,
      RATE_LIMIT_MAX_REQUESTS,
    );
    if (!rate.allowed) {
      return jsonResponse({
        error: { code: "RATE_LIMITED", message: "Too many report attempts. Try again later." },
      }, 429, { "Retry-After": String(rate.retryAfterSeconds ?? RATE_LIMIT_WINDOW_MS / 1_000) });
    }
    if (parsed.lead.priceAlert?.enabled && (!priceAlertOrigin() || !getEmailConfigurationStatus().configured)) {
      return jsonResponse({ error: { code: "ALERTS_UNAVAILABLE", message: "Price alerts are temporarily unavailable." } }, 503);
    }
    const snapshot = await saveReportSnapshot(
      parsed.workloads,
      parsed.lead,
      parsed.idempotencyKey,
      {
        store,
        retentionSeconds: getReportRetentionSeconds(),
      },
    );
    const url = new URL(`/reports/${snapshot.reportId}`, request.url).toString();
    if (parsed.lead.email) {
      try {
        await sendReportEmail({
          to: parsed.lead.email,
          reportUrl: url,
          idempotencyKey: parsed.idempotencyKey,
          snapshot,
        });
        await store.updateReportEmailStatus?.(snapshot.reportId, "sent");
      } catch {
        try {
          await store.updateReportEmailStatus?.(snapshot.reportId, "failed");
        } catch {
          // A report that was already persisted must remain usable if email-status bookkeeping is unavailable.
        }
      }
    }
    return jsonResponse({ data: { reportId: snapshot.reportId, url } }, 201);
  } catch (error) {
    if (error instanceof StoreUnavailable) {
      console.error("Report save storage failure", error.diagnostics);
      return jsonResponse({
        error: {
          code: "STORE_UNAVAILABLE",
          message: "Reports are temporarily unavailable. Try again later.",
        },
      }, 503);
    }
    return jsonResponse({
      error: {
        code: "REPORT_SAVE_FAILED",
        message: "The report could not be saved. The local report remains available; try again.",
      },
    }, 500);
  }
}
