import { ArrowDownRight, ChartNoAxesColumnIncreasing } from "lucide-react";
import { estimateReport } from "@/lib/cost-engine";
import ScrollParallax from "./scroll-parallax";

const request = {
  currentModel: "gpt-5.4",
  comparisonModel: "gpt-5.4-mini",
  requests: 1_000_000,
  inputTokens: 2_000,
  outputTokens: 100,
  task: "code",
  quality: "balanced",
  prefixPercent: 0,
  cacheHitPercent: 0,
  batchPercent: 0,
  routingPercent: 0,
  committed: false,
} as const;

const example = estimateReport([request]);
const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export default function ProductPreview() {
  const columns = [
    { title: "Current", model: "GPT-5.4", amount: example.currentMonthly },
    {
      title: "Scenario",
      model: "GPT-5.4 mini",
      amount: example.optimizedMonthly,
    },
  ];
  const scale = Math.ceil(example.currentMonthly / 2_000) * 2_000;

  return (
    <ScrollParallax>
      <figure
        id="example"
        tabIndex={-1}
        className="ledger rise-in"
        aria-labelledby="example-title"
      >
      <figcaption className="ledger-header">
        <div className="flex items-center gap-3">
          <span className="ledger-icon">
            <ChartNoAxesColumnIncreasing size={18} aria-hidden="true" />
          </span>
          <div>
            <strong id="example-title">Spend comparison</strong>
            <p>Example workload</p>
          </div>
        </div>
        <span className="ledger-unit">USD / month</span>
      </figcaption>
      <div className="ledger-graph">
        <div className="ledger-axis" aria-hidden="true">
          {[scale, scale * 0.75, scale * 0.5, scale * 0.25, 0].map((amount) => (
            <span key={amount}>{amount ? `$${amount / 1000}k` : "$0"}</span>
          ))}
        </div>
        <div className="ledger-plot">
          <div className="ledger-grid" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
          {columns.map(({ title, model, amount }) => (
            <div className="ledger-series" key={title}>
              <div
                className="ledger-bar-area"
                style={{ height: `${(amount / scale) * 100}%` }}
              >
                <span className="ledger-amount">{usd.format(amount)}</span>
                <div className="ledger-bar" aria-hidden="true" />
              </div>
              <div className="ledger-series-label">
                <strong>{title}</strong>
                <span>{model}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="ledger-footer">
        <div>
          <p className="ledger-caption">Estimated monthly savings</p>
          <p className="ledger-total">{usd.format(example.monthlySavings)}</p>
        </div>
        <ArrowDownRight size={27} strokeWidth={1.5} aria-hidden="true" />
      </div>
      <p className="ledger-footnote">
        Sample estimate for 1M requests per month at published text-token rates.
      </p>
      </figure>
    </ScrollParallax>
  );
}
