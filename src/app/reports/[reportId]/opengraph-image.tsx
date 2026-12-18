import { ImageResponse } from "next/og";
import { createReportOgData, readReportSnapshot } from "@/lib/report-service";

export const runtime = "nodejs";
export const alt = "Meterline LLM savings report";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

function displayMoney(value: number, maxLength = 11) {
  const full = new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD", maximumFractionDigits: 0,
  }).format(value);
  if (full.length <= maxLength) return full;
  return new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1,
  }).format(value);
}

function shortModelName(name: string) {
  return name.length > 27 ? `${name.slice(0, 26).trimEnd()}…` : name;
}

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
  const { currentMonthly, optimizedMonthly, monthlySavings, lines } = snapshot.report;
  const isIncrease = monthlySavings < 0;
  const savings = displayMoney(Math.abs(monthlySavings), 9);
  const scale = Math.max(currentMonthly, optimizedMonthly, 1);
  const modelSummary = lines.length === 1
    ? [lines[0].currentModel.label, lines[0].comparisonModel.label]
        .map(shortModelName)
        .filter((label, index, labels) => index === 0 || label !== labels[0])
        .join("  →  ")
    : `${lines.length} workloads modeled`;

  return new ImageResponse(
    (
      <div
        style={{
          background: "#071d18",
          color: "#f5f8ef",
          display: "flex",
          flexDirection: "column",
          height: "100%",
          padding: "48px 58px 42px",
          width: "100%",
        }}
      >
        <div style={{ alignItems: "center", display: "flex", justifyContent: "space-between", width: "100%" }}>
          <div style={{ alignItems: "center", display: "flex", gap: 14 }}>
            <div style={{ alignItems: "center", background: "#b9e68b", borderRadius: 14, display: "flex", height: 54, justifyContent: "center", position: "relative", width: 54 }}>
              <div style={{ background: "#0c3b2e", borderRadius: 3, height: 30, transform: "rotate(18deg)", width: 4 }} />
              <div style={{ background: "#0c3b2e", borderRadius: 3, height: 30, marginLeft: 8, transform: "rotate(18deg)", width: 4 }} />
            </div>
            <div style={{ display: "flex", fontSize: 32, fontWeight: 700, letterSpacing: -1.5 }}>{og.brand}</div>
          </div>
          <div style={{ border: "1px solid #366052", borderRadius: 999, color: "#b9e68b", display: "flex", fontSize: 15, fontWeight: 700, letterSpacing: 1.5, padding: "10px 16px" }}>LLM COST FORECAST</div>
        </div>
        <div style={{ background: "#254d40", display: "flex", height: 1, marginTop: 28, width: "100%" }} />
        <div style={{ alignItems: "stretch", display: "flex", flex: 1, gap: 28, paddingTop: 34, width: "100%" }}>
          <div style={{ background: isIncrease ? "#38251f" : "#0f4a38", border: `1px solid ${isIncrease ? "#91533c" : "#2f8060"}`, borderRadius: 24, display: "flex", flex: 1, flexDirection: "column", justifyContent: "space-between", minWidth: 0, padding: "30px 34px" }}>
            <div style={{ color: isIncrease ? "#f0a27d" : "#b9e68b", display: "flex", fontSize: 16, fontWeight: 700, letterSpacing: 1.8 }}>
              {isIncrease ? "MONTHLY COST INCREASE" : monthlySavings === 0 ? "NO MONTHLY SAVINGS" : "ESTIMATED MONTHLY SAVINGS"}
            </div>
            <div style={{ color: "#f5f8ef", display: "flex", fontSize: savings.length > 8 ? 82 : 112, fontWeight: 700, letterSpacing: -6, lineHeight: 1, marginTop: 18 }}>
              {savings}
            </div>
            <div style={{ alignItems: "center", display: "flex", gap: 10, marginTop: 20 }}>
              <div style={{ background: isIncrease ? "#d57958" : "#b9e68b", borderRadius: 99, display: "flex", height: 8, width: 52 }} />
              <div style={{ color: isIncrease ? "#f0a27d" : "#cfe9c0", display: "flex", fontSize: 17 }}>{isIncrease ? "review this scenario" : "potential reduction"}</div>
            </div>
          </div>
          <div style={{ background: "#0b2c24", border: "1px solid #254d40", borderRadius: 24, display: "flex", flexDirection: "column", gap: 24, padding: "26px 28px", width: 440 }}>
            <div style={{ color: "#9db8aa", display: "flex", fontSize: 16, fontWeight: 700, letterSpacing: 1.5 }}>MONTHLY SPEND</div>
            {([
              { label: "Current", value: currentMonthly, color: "#628c7a" },
              { label: "Optimized", value: optimizedMonthly, color: "#b9e68b" },
            ] as const).map(({ label, value, color }) => (
              <div key={label} style={{ display: "flex", flexDirection: "column", gap: 10, width: "100%" }}>
                <div style={{ alignItems: "baseline", display: "flex", justifyContent: "space-between", width: "100%" }}>
                  <div style={{ color: "#d4e2d7", display: "flex", fontSize: 20 }}>{label}</div>
                  <div style={{ color: "#f5f8ef", display: "flex", fontSize: 25, fontWeight: 700 }}>{displayMoney(value, 10)}</div>
                </div>
                <div style={{ background: "#163c31", borderRadius: 99, display: "flex", height: 14, overflow: "hidden", width: "100%" }}>
                  <div style={{ background: color, borderRadius: 99, display: "flex", height: 14, width: `${Math.max(value > 0 ? 3 : 0, Math.min(100, (value / scale) * 100))}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div style={{ alignItems: "center", borderTop: "1px solid #254d40", color: "#9db8aa", display: "flex", fontSize: 17, justifyContent: "space-between", paddingTop: 20, width: "100%" }}>
          <div style={{ display: "flex", maxWidth: 700 }}>{modelSummary}</div>
          <div style={{ display: "flex" }}>Pricing checked {og.catalogChecked}</div>
        </div>
      </div>
    ),
    size,
  );
}
