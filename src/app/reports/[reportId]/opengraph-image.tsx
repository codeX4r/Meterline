import { ImageResponse } from "next/og";
import { createReportOgData, readReportSnapshot } from "@/lib/report-service";

export const runtime = "nodejs";
export const alt = "Meterline LLM savings report";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

function displayMoney(value: number) {
  if (value < 1_000_000) return money.format(value);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

function shortModelName(name: string) {
  return name.length > 24 ? `${name.slice(0, 23).trimEnd()}…` : name;
}

function SpendBar({
  value,
  maximum,
  tone,
}: {
  value: number;
  maximum: number;
  tone: "current" | "optimized" | "increase" | "flat";
}) {
  const filled = value <= 0 ? 0 : Math.max(1, Math.round((value / maximum) * 40));
  const fillColor =
    tone === "current"
      ? "#83b0a0"
      : tone === "increase"
        ? "#d57958"
        : tone === "flat"
          ? "#c7b36d"
          : "#b9e68b";
  const emptyColor =
    tone === "increase" ? "#482c24" : tone === "flat" ? "#403923" : "#183b32";

  return (
    <div style={{ display: "flex", gap: 5, height: 26, width: "100%" }}>
      {Array.from({ length: 40 }, (_, index) => (
        <div
          key={index}
          style={{
            background: index < filled ? fillColor : emptyColor,
            borderRadius: 4,
            height: "100%",
            transform: "skew(-18deg)",
            width: 7,
          }}
        />
      ))}
    </div>
  );
}

export default async function Image({
  params,
}: {
  params: Promise<{ reportId: string }>;
}) {
  const { reportId } = await params;
  let snapshot;
  try {
    snapshot = await readReportSnapshot(reportId);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  if (!snapshot) return new Response("Not found", { status: 404 });

  const og = createReportOgData(snapshot);
  const { currentMonthly, optimizedMonthly, monthlySavings, lines } =
    snapshot.report;
  const isFlat =
    monthlySavings === 0 ||
    (currentMonthly > 0 && Math.abs(monthlySavings) / currentMonthly < 0.01);
  const isIncrease = monthlySavings < 0 && !isFlat;
  const accent = isIncrease ? "#e49370" : isFlat ? "#d9c783" : "#b9e68b";
  const savings = displayMoney(Math.abs(monthlySavings));
  const reductionRate =
    currentMonthly > 0
      ? Math.round((Math.abs(monthlySavings) / currentMonthly) * 1000) / 10
      : 0;
  const modelSummary =
    lines.length === 1
      ? `${shortModelName(lines[0].currentModel.label)}  →  ${shortModelName(lines[0].comparisonModel.label)}`
      : `${lines.length} workloads modeled`;
  const maximum = Math.max(currentMonthly, optimizedMonthly, 1);

  return new ImageResponse(
    (
      <div
        style={{
          background: "#071d18",
          color: "#f3f8ef",
          display: "flex",
          flexDirection: "column",
          height: "100%",
          justifyContent: "space-between",
          padding: "44px 56px 34px",
          width: "100%",
        }}
      >
        <div style={{ alignItems: "center", display: "flex", justifyContent: "space-between" }}>
          <div style={{ alignItems: "center", display: "flex", gap: 13 }}>
            <div style={{ alignItems: "center", background: "#b9e68b", borderRadius: 12, display: "flex", height: 46, justifyContent: "center", width: 46 }}>
              <div style={{ color: "#0a3025", display: "flex", fontSize: 27, fontWeight: 800, letterSpacing: -6, paddingRight: 6, transform: "skew(-16deg)" }}>{"//"}</div>
            </div>
            <div style={{ display: "flex", fontSize: 29, fontWeight: 650, letterSpacing: -1.4 }}>{og.brand}</div>
          </div>
          <div style={{ color: "#b9e68b", display: "flex", fontSize: 14, fontWeight: 600, letterSpacing: 3 }}>LLM COST FORECAST</div>
        </div>

        <div style={{ background: "#25483d", display: "flex", height: 1, width: "100%" }} />

        <div style={{ alignItems: "center", display: "flex", flex: 1, gap: 58, padding: "32px 0" }}>
          <div style={{ display: "flex", flex: 0.86, flexDirection: "column", justifyContent: "center", minWidth: 0 }}>
            <div style={{ color: "#9fb9ad", display: "flex", fontSize: 16, fontWeight: 600, letterSpacing: 2.4 }}>
              {isIncrease ? "MONTHLY COST INCREASE" : isFlat ? "NEAR THE SAME MONTHLY SPEND" : "ESTIMATED MONTHLY SAVINGS"}
            </div>
            <div style={{ color: isFlat ? "#f3f8ef" : accent, display: "flex", fontSize: savings.length > 9 ? 84 : 112, fontWeight: 650, letterSpacing: -7, lineHeight: 1, marginTop: 13 }}>
              {savings}
            </div>
            <div style={{ alignItems: "center", color: accent, display: "flex", fontSize: 22, gap: 10, marginTop: 18 }}>
              <span style={{ display: "flex", fontSize: 29, lineHeight: 1 }}>{isIncrease ? "↗" : isFlat ? "=" : "↘"}</span>
              {isIncrease
                ? `${reductionRate}% higher monthly spend`
                : isFlat
                  ? "Approximately equivalent budget"
                  : `${reductionRate}% lower spend`}
            </div>
          </div>

          <div style={{ background: "#25483d", display: "flex", height: 220, width: 1 }} />

          <div style={{ display: "flex", flex: 1.14, flexDirection: "column", gap: 22, justifyContent: "center", minWidth: 0 }}>
            <div style={{ color: "#9fb9ad", display: "flex", fontSize: 16, fontWeight: 600, letterSpacing: 2.4, marginBottom: 1 }}>MONTHLY SPEND</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
              <div style={{ alignItems: "baseline", display: "flex", justifyContent: "space-between" }}>
                <div style={{ alignItems: "baseline", color: "#dce8dd", display: "flex", gap: 9 }}>
                  <span style={{ display: "flex", fontSize: 22 }}>{lines.length === 1 ? shortModelName(lines[0].currentModel.label) : "Current workload mix"}</span>
                  <span style={{ color: "#76958a", display: "flex", fontSize: 15 }}>Current</span>
                </div>
                <div style={{ color: "#f3f8ef", display: "flex", fontSize: 25, fontWeight: 600 }}>{displayMoney(currentMonthly)}</div>
              </div>
              <SpendBar value={currentMonthly} maximum={maximum} tone="current" />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
              <div style={{ alignItems: "baseline", display: "flex", justifyContent: "space-between" }}>
                <div style={{ alignItems: "baseline", color: "#dce8dd", display: "flex", gap: 9 }}>
                  <span style={{ display: "flex", fontSize: 22 }}>{lines.length === 1 ? shortModelName(lines[0].comparisonModel.label) : "Recommended mix"}</span>
                  <span style={{ color: "#76958a", display: "flex", fontSize: 15 }}>Scenario</span>
                </div>
                <div style={{ color: isIncrease ? "#e49370" : isFlat ? "#d9c783" : "#b9e68b", display: "flex", fontSize: 25, fontWeight: 600 }}>{displayMoney(optimizedMonthly)}</div>
              </div>
              <SpendBar value={optimizedMonthly} maximum={maximum} tone={isIncrease ? "increase" : isFlat ? "flat" : "optimized"} />
            </div>
          </div>
        </div>

        <div style={{ alignItems: "center", borderTop: "1px solid #25483d", color: "#9fb9ad", display: "flex", fontSize: 16, justifyContent: "space-between", paddingTop: 19 }}>
          <div style={{ alignItems: "center", display: "flex", gap: 11, minWidth: 0 }}>
            <span style={{ color: "#b9e68b", display: "flex", fontSize: 22, fontWeight: 700 }}>/</span>
            <span style={{ display: "flex" }}>{modelSummary}</span>
          </div>
          <div style={{ display: "flex", marginLeft: 20, whiteSpace: "nowrap" }}>Pricing checked {og.catalogChecked}</div>
        </div>
      </div>
    ),
    size,
  );
}
