import { ImageResponse } from "next/og";
import { createReportOgData, readReportSnapshot } from "@/lib/report-service";

export const runtime = "nodejs";
export const alt = "Meterline LLM savings report";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ reportId: string }> }) {
  const { reportId } = await params;
  let snapshot;
  try {
    snapshot = await readReportSnapshot(reportId);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  if (!snapshot) return new Response("Not found", { status: 404 });
  const og = createReportOgData(snapshot);

  return new ImageResponse(
    (
      <div
        style={{
          background: "#f7f8f6",
          color: "#17211b",
          display: "flex",
          flexDirection: "column",
          height: "100%",
          justifyContent: "space-between",
          padding: "72px",
          width: "100%",
        }}
      >
        <div style={{ color: "#286d53", display: "flex", fontSize: 32, fontWeight: 700 }}>
          {og.brand}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ color: "#5c685f", display: "flex", fontSize: 30 }}>Estimated monthly savings</div>
          <div style={{ display: "flex", fontSize: 94, fontWeight: 700 }}>
            {og.savings}
          </div>
          <div style={{ color: "#5c685f", display: "flex", fontSize: 26 }}>
            Read-only LLM cost forecast
          </div>
        </div>
        <div style={{ color: "#5c685f", display: "flex", fontSize: 22 }}>
          Pricing catalog checked {og.catalogChecked}
        </div>
      </div>
    ),
    size,
  );
}
