import { setTimeout as delay } from "node:timers/promises";
import { getEmailConfigurationStatus, isEmailThrottled, sendPriceAlertEmail } from "./email-service.ts";
import { checkOfficialPrices } from "./official-pricing.ts";
import { defaultPriceAlert, priceAlertPreferenceSchema } from "./price-alert-preference.ts";
import { priceAlertDetails, reportPriceDependencies } from "./price-alert-logic.ts";
import { models, type ModelId } from "./model-registry.ts";
import { priceChanges } from "./pricing.ts";
import { buildReportSnapshot } from "./report-service.ts";
import type { getPricingStores, PriceAlertRow } from "./server-store.ts";

type Stores = NonNullable<ReturnType<typeof getPricingStores>>;
type MonitorStores = {
  redis: Pick<Stores["redis"], "lockPricing">;
  reports: Pick<Stores["reports"],
    "getActivePricing" | "hasPricingCheck" | "acceptPricing" | "pendingPricing" | "legacyReports" |
    "indexLegacyReport" | "affectedReports" | "refreshReport" | "markPricingProcessed" | "pendingAlerts" | "updateAlert">;
};
const remaining = (deadline: number) => Date.now() < deadline;

export async function runPricingMonitor(
  { redis, reports }: MonitorStores,
  origin: string | null,
  check = checkOfficialPrices,
  send = sendPriceAlertEmail,
) {
  const startedAt = new Date().toISOString();
  // Reserve delivery time even when a large refresh has to continue the next day.
  const begun = Date.now();
  const refreshDeadline = begun + 135_000;
  const deliveryDeadline = begun + 245_000;
  const metrics = {
    startedAt, providersChecked: 0, changesDetected: 0, changedModels: [] as ModelId[], changedProviders: [] as string[],
    reportsAffected: 0, reportsRecalculated: 0, emailsSent: 0,
    errors: [] as string[], pending: false,
  };
  let release: (() => Promise<void>) | null = null;
  let status = "complete";
  let phase = "lease";
  try {
    release = await redis.lockPricing();
    if (!release) return { status: "locked", ...metrics, finishedAt: new Date().toISOString() };

    phase = "pricing check";
    const day = startedAt.slice(0, 10);
    if (!await reports.hasPricingCheck(day)) {
      const previous = await reports.getActivePricing();
      const { prices, checks } = await check(previous.prices, day);
      const changes = priceChanges(previous.prices, prices);
      metrics.providersChecked = checks.length;
      metrics.changesDetected = Object.keys(changes).length;
      metrics.changedModels = [...new Set(Object.keys(changes).map((key) => key.split(":")[0] as ModelId))];
      metrics.changedProviders = [...new Set(metrics.changedModels.map((id) => models[id].provider))];
      metrics.errors.push(...checks.flatMap(({ provider, status }) => status === "verified" ? [] : [provider + ": " + status]));
      await reports.acceptPricing(startedAt, new Date().toISOString(), checks, prices, changes);
    } else {
      status = "already checked";
    }

    phase = "report refresh";
    let pending = await reports.pendingPricing();
    if (pending) {
      // Old reports get dependency metadata once, without running the optimizer.
      for (let rows = await reports.legacyReports(); rows.length && remaining(refreshDeadline); rows = await reports.legacyReports()) {
        for (const snapshot of rows) {
          if (!remaining(refreshDeadline)) break;
          await reports.indexLegacyReport(snapshot);
        }
      }
    }
    while (pending && remaining(refreshDeadline)) {
      const { pricing, changes } = pending;
      const rows = await reports.affectedReports(pricing.version, Object.keys(changes));
      if (!rows.length) {
        await reports.markPricingProcessed(pricing.version, new Date().toISOString());
        pending = await reports.pendingPricing();
        continue;
      }
      for (const { snapshot, lead } of rows) {
        if (!remaining(refreshDeadline)) break;
        metrics.reportsAffected++;
        const next = buildReportSnapshot(snapshot.workloads, snapshot.reportId, new Date(), pricing);
        const configured = priceAlertPreferenceSchema.safeParse(lead?.price_alert);
        // Earlier signups explicitly asked about price drops only.
        const legacyOptIn = lead?.price_alert == null && lead?.price_drop_alert &&
          reportPriceDependencies(snapshot).some((key) => {
            const change = changes[key];
            return change?.next !== undefined && change.previous !== undefined && change.next < change.previous;
          });
        const preference = configured.success ? configured.data : legacyOptIn ? defaultPriceAlert : null;
        const details = preference ? priceAlertDetails(snapshot, next, preference) : null;
        if (await reports.refreshReport(next, snapshot.pricingVersion ?? 0, details)) metrics.reportsRecalculated++;
      }
    }
    metrics.pending = !!pending;

    phase = "email delivery";
    const { provider, configured } = getEmailConfigurationStatus();
    for (let rows = await reports.pendingAlerts(startedAt); rows.length; rows = await reports.pendingAlerts(startedAt)) {
      if (!remaining(deliveryDeadline) || !origin || !configured || provider === "unknown") {
        metrics.pending = true;
        if (!origin || !configured) metrics.errors.push("alert email configuration unavailable");
        break;
      }
      for (const event of rows) {
        if (!remaining(deliveryDeadline)) {
          metrics.pending = true;
          break;
        }
        await deliver(event, provider, origin, reports, metrics, send);
      }
      if (!remaining(deliveryDeadline)) break;
    }
  } catch {
    status = "retry";
    metrics.errors.push(phase + " failed");
  } finally {
    if (release) {
      try {
        await release();
      } catch {
        metrics.errors.push("lease release failed");
      }
    }
  }
  return { status, ...metrics, finishedAt: new Date().toISOString() };
}

async function deliver(event: PriceAlertRow, provider: "ses" | "resend", origin: string,
  reports: MonitorStores["reports"], metrics: { errors: string[]; emailsSent: number; pending: boolean },
  send: typeof sendPriceAlertEmail) {
  const now = new Date();
  const attempted_at = now.toISOString();
  if (event.state === "sending" && (event.provider !== "resend" || provider !== "resend" ||
      now.getTime() - Date.parse(event.first_attempt_at ?? "") >= 23 * 60 * 60 * 1_000 || !event.first_attempt_at)) {
    // SES has no idempotency key and Resend's expires. Do not repeat an ambiguous delivery.
    await reports.updateAlert(event, { state: "uncertain", attempted_at });
    metrics.errors.push("alert delivery could not be confirmed");
    return;
  }
  const first_attempt_at = event.first_attempt_at ?? attempted_at;
  await reports.updateAlert(event, { state: "sending", provider, first_attempt_at, attempted_at });
  for (let attempt = 0; attempt < (provider === "resend" ? 2 : 1); attempt++) {
    try {
      await delay(550);
      await send(provider, event.meterline_report_leads.email, origin, event.report_id, event.pricing_version, event.details);
    } catch (error) {
      if (attempt === 0 && !event.first_attempt_at && isEmailThrottled(error)) {
        await reports.updateAlert(event, { state: "pending", provider: null, first_attempt_at: null, attempted_at });
        metrics.pending = true;
        metrics.errors.push("alert email provider throttled requests");
        return;
      }
      if (provider === "resend" && attempt === 0) continue;
      if (provider === "ses") await reports.updateAlert(event, { state: "uncertain", attempted_at });
      else metrics.pending = true;
      metrics.errors.push("alert email request failed");
      return;
    }
    await reports.updateAlert(event, { state: "sent", sent_at: new Date().toISOString() });
    metrics.emailsSent++;
    return;
  }
}
