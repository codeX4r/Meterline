import { z } from "zod";
import { sendReportEmail } from "@/lib/email-service";
import { saveReportSnapshot } from "@/lib/report-service";
import {
  reportSaveRequestSchema,
} from "@/lib/report-schema";
import {
  getReportRetentionSeconds,
  getServerStore,
  getStoreConfigurationStatus,
  StoreUnavailable,
} from "@/lib/server-store";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 64_000;

function jsonResponse(body: unknown, status: number) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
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
      const missing = getStoreConfigurationStatus().missing;
      const accessDenied = error.diagnostics.status === 401 || error.diagnostics.status === 403;
      return jsonResponse({
        error: {
          code: "STORE_UNAVAILABLE",
          message: missing.length > 0
            ? `Reports need these server variables: ${missing.join(", ")}.`
            : accessDenied
              ? "Report storage needs server configuration. Please contact the site owner."
              : "Reports are temporarily unavailable. Try again later.",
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
