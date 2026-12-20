import { timingSafeEqual } from "node:crypto";
import { priceAlertOrigin } from "../../../../lib/email-service.ts";
import { runPricingMonitor } from "../../../../lib/pricing-monitor.ts";
import { getPricingStores } from "../../../../lib/server-store.ts";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ status: "unavailable" }, { status: 503 });
  const expected = Buffer.from("Bearer " + secret);
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return Response.json({ status: "unauthorized" }, { status: 401 });
  }
  const stores = getPricingStores();
  if (!stores) return Response.json({ status: "unavailable" }, { status: 503 });
  const run = await runPricingMonitor(stores, priceAlertOrigin());
  console.info("meterline.pricing-monitor", run);
  return Response.json(run, { status: run.status === "retry" ? 503 : 200 });
}
