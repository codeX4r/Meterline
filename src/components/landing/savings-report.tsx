"use client";

import { useRef, useState, type FormEvent } from "react";
import { estimateReport, qualityTierLabels, type Workload } from "@/lib/cost-engine";
import { providers } from "@/lib/model-registry";
import { absoluteThresholds, defaultPriceAlert, percentageThresholds } from "@/lib/price-alert-preference";
import { leadFieldsSchema, type LeadFields } from "@/lib/report-schema";
import { reportOutcome } from "@/lib/report-outcome";
import { Button } from "@/components/ui/button";

type Report = ReturnType<typeof estimateReport>;
type Line = Report["lines"][number];
type Figures = Pick<
  Report,
  | "currentMonthly"
  | "optimizedMonthly"
  | "monthlySavings"
  | "currentAnnual"
  | "optimizedAnnual"
  | "annualSavings"
>;

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

const levers = [
  ["modelSavings", "Model switch at standard rates"],
  ["batchSavings", "Batch discount on eligible requests"],
  ["cacheSavings", "Net cache savings on online requests"],
  ["routingSavings", "Net routing savings on eligible online requests"],
  ["committedSavings", "Assumed 20% committed-capacity discount"],
] as const;

function FiguresTable({ figures, label }: { figures: Figures; label: string }) {
  return (
    <table
      aria-label={label}
      className="w-full table-fixed text-left text-xs tabular-nums wrap-anywhere sm:text-sm"
    >
      <thead className="text-slate-600">
        <tr>
          <th scope="col" className="w-1/4 py-2 pr-2">
            Spend
          </th>
          <th scope="col" className="p-2 text-right">
            Monthly
          </th>
          <th scope="col" className="py-2 pl-2 text-right">
            Annual
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200">
        <tr>
          <th scope="row" className="py-2 pr-2 font-medium">
            Current
          </th>
          <td className="p-2 text-right">
            {dollars.format(figures.currentMonthly)}
          </td>
          <td className="py-2 pl-2 text-right">
            {dollars.format(figures.currentAnnual)}
          </td>
        </tr>
        <tr>
          <th scope="row" className="py-2 pr-2 font-medium">
            Scenario
          </th>
          <td className="p-2 text-right">
            {dollars.format(figures.optimizedMonthly)}
          </td>
          <td className="py-2 pl-2 text-right">
            {dollars.format(figures.optimizedAnnual)}
          </td>
        </tr>
        <tr className="font-semibold">
          <th scope="row" className="py-2 pr-2">
            Savings
          </th>
          <td className="p-2 text-right">
            {dollars.format(figures.monthlySavings)}
          </td>
          <td className="py-2 pl-2 text-right">
            {dollars.format(figures.annualSavings)}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function Contributions({
  lines,
  chart = false,
}: {
  lines: Line[];
  chart?: boolean;
}) {
  const amounts = levers.map(([key]) =>
    lines.reduce((total, line) => total + line[key], 0),
  );
  const scale = Math.max(1, ...amounts.map((amount) => Math.abs(amount)));
  return (
    <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
      {levers.map(([key, label], index) => (
        <li key={key}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span>{label}</span>
            <strong className="tabular-nums">
              {dollars.format(amounts[index])}
            </strong>
          </div>
          {chart && (
            <div
              aria-hidden="true"
              className="mt-1.5 h-1.5 rounded-full bg-muted"
            >
              <div
                className={`report-bar h-full rounded-full ${amounts[index] < 0 ? "bg-amber-700" : "bg-chart-1"}`}
                style={{
                  width: `${(Math.abs(amounts[index]) / scale) * 100}%`,
                }}
              />
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

function PriceLinks({ line }: { line: Line }) {
  const selected = [
    line.currentModel,
    line.comparisonModel,
    line.routingModel,
  ].filter((model) => model !== undefined);
  const pricing = new Map(
    selected.map((model) => [
      model.pricingSource,
      `${providers[model.provider]} token pricing`,
    ]),
  );
  pricing.set(
    line.comparisonModel.batch.source,
    pricing.get(line.comparisonModel.batch.source) ?? "Batch billing rules",
  );
  pricing.set(
    line.comparisonModel.cache.source,
    pricing.get(line.comparisonModel.cache.source) ?? "Prompt caching rules",
  );
  return (
    <ul
      aria-label="Pricing references"
      className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-primary"
    >
      {[...pricing].map(([url, label]) => (
        <li key={url}>
          <a
            className="underline underline-offset-2 hover:text-foreground"
            href={url}
          >
            {label}
          </a>
        </li>
      ))}
    </ul>
  );
}

export default function SavingsReport({ report, workloads, pricingDate, alertsAvailable, alertsPreview }: {
  report: Report; workloads: Workload[]; pricingDate: string; alertsAvailable: boolean; alertsPreview: boolean;
}) {
  const [lead, setLead] = useState<LeadFields>({ email: "" });
  const [saveState, setSaveState] = useState<"idle" | "saving" | "success" | "error">("idle");
  const [saveError, setSaveError] = useState("");
  const [publicUrl, setPublicUrl] = useState("");
  const [emailDeliveryFailed, setEmailDeliveryFailed] = useState(false);
  const idempotencyKey = useRef({ payload: "", key: "" });
  const outcome = reportOutcome(report.monthlySavings);
  const preference = lead.priceAlert?.enabled ? lead.priceAlert : null;
  const legacySignup = !alertsAvailable && outcome === "price-drop";

  function changePreference(priceAlert: LeadFields["priceAlert"]) {
    setLead({ ...lead, priceAlert });
    setSaveState("idle");
  }

  async function saveAndShare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (alertsPreview) return;
    const validatedLead = leadFieldsSchema.safeParse({
      ...lead,
      priceAlert: alertsAvailable ? lead.priceAlert : undefined,
      priceDropAlert: legacySignup ? lead.priceDropAlert : undefined,
    });
    if (!validatedLead.success) {
      setSaveError("Enter a valid email address to save your report.");
      setSaveState("error");
      return;
    }
    setSaveState("saving");
    setSaveError("");
    const payloadKey = JSON.stringify({ workloads, lead: validatedLead.data });
    if (idempotencyKey.current.payload !== payloadKey) {
      idempotencyKey.current = {
        payload: payloadKey,
        key: globalThis.crypto.randomUUID().replaceAll("-", ""),
      };
    }
    try {
      const response = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workloads, lead: validatedLead.data, idempotencyKey: idempotencyKey.current.key }),
      });
      const payload = (await response.json()) as { data?: { url?: string; emailDelivery?: string }; error?: { message?: string } };
      if (!response.ok || !payload.data?.url) throw new Error(payload.error?.message ?? "The report could not be saved.");
      setPublicUrl(payload.data.url);
      setEmailDeliveryFailed(payload.data.emailDelivery === "failed");
      setSaveState("success");
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "The report could not be saved. Try again.");
      setSaveState("error");
    }
  }

  return (
    <section
      aria-labelledby="report-title"
      className="workbench-panel report-enter mt-5"
    >
      <h3
        id="report-title"
        tabIndex={-1}
        className="mb-4 rounded-sm text-2xl font-semibold tracking-tight"
      >
        Savings report
      </h3>
      <dl className="report-highlight grid grid-cols-2 gap-4 text-sm">
        <div>
          <dt>Monthly savings</dt>
          <dd className="mt-1 tabular-nums">
            {dollars.format(report.monthlySavings)}
          </dd>
        </div>
        <div>
          <dt>Annual savings</dt>
          <dd className="mt-1 tabular-nums">
            {dollars.format(report.annualSavings)}
          </dd>
        </div>
      </dl>
      <p className="my-3 text-sm text-muted-foreground">
        Baseline uses uncached standard text rates. Annual figures assume steady
        usage. Forecasts hold token volumes constant across models.
      </p>
      <FiguresTable figures={report} label="Total spend and savings" />
      {outcome === "meterline" && (
        <aside className="mt-4 rounded-lg border border-primary/30 bg-accent/50 p-4 text-sm sm:p-5">
          <h4 className="font-semibold">Capture more with Meterline</h4>
          <p className="mt-1 text-muted-foreground">Explore committed capacity for this stack. When selected, the scenario models a flat 20% discount on remaining spend; actual terms may differ.</p>
          <a className="mt-3 inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-2" href="#save-report-title">Save this estimate</a>
        </aside>
      )}
      <h4 className="mt-5 font-semibold">
        Total monthly contributions in application order
      </h4>
      <Contributions lines={report.lines} chart />
      <details className="estimate-options mt-4 text-sm">
        <summary>How the estimates are applied</summary>
        <p className="pb-3 text-muted-foreground">
          Batch traffic stays on the scenario model. Cache pricing applies to
          its online traffic, and routing replaces the applicable share of that
          net online cost with uncached small-model spend. The assumed
          commitment discount applies last to the remaining scenario spend.
        </p>
      </details>
      {outcome === "price-drop" && (
        <p className="mt-3 text-sm text-slate-600">
          Estimated savings are under $50 per month for these inputs. We won’t claim savings that aren’t here. You can request price-drop updates for this stack below.
        </p>
      )}
      {report.lines.map((line, index) => (
        <section
          key={index}
          className="mt-5 min-w-0 rounded-lg border border-border bg-background p-3 sm:p-5"
        >
          <h4 className="font-semibold text-slate-950">Workload {index + 1}</h4>
          <p className="mt-1 text-xs font-semibold text-primary">
            {line.comparisonMode === "auto" ? "Automatic recommendation" : line.comparisonMode === "keep-current" ? "Current model retained" : "Manual comparison"}
          </p>
          <p className="my-2 wrap-break-word text-sm text-slate-800">
            {line.comparisonModel === line.currentModel
              ? `Keep ${line.currentModel.label}`
              : `${line.currentModel.label} → ${line.comparisonModel.label}`}
            {line.routingModel
              ? ` · Route eligible requests to ${line.routingModel.label}`
              : ""}
          </p>
          {line.comparisonMode === "specific-model" && (
            <p className="mb-3 text-sm text-slate-700">
              Current model {dollars.format(line.currentMonthly)}/month · Selected model {dollars.format(line.primaryMonthly)}/month at standard rates · {line.modelSavings >= 0 ? "Potential model savings" : "Additional model cost"} {dollars.format(Math.abs(line.modelSavings))}/month.
            </p>
          )}
          {line.selectedEvidence && (line.comparisonMode === "specific-model" || line.comparisonModel !== line.currentModel) && (
            <p className="mb-3 text-sm text-slate-700">
              Quality tier: {qualityTierLabels[line.selectedEvidence.quality]}. Trade-off: {line.selectedEvidence.tradeoff} Evidence: {line.selectedEvidence.summary}{" "}
              <a className="text-primary underline underline-offset-2" href={line.selectedEvidence.source}>Task evidence</a>.
            </p>
          )}
          {line.comparisonMode === "specific-model" && !line.selectedEvidence && (
            <p className="mb-3 text-sm text-amber-900">Quality tier: Unverified for this task. <a className="underline" href={line.comparisonModel.modelSource}>Model information</a>.</p>
          )}
          <FiguresTable
            figures={line}
            label={`Workload ${index + 1} spend and savings`}
          />
          <Contributions lines={[line]} />
          {line.notices.length > 0 && (
            <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-amber-900">
              {line.notices.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
          {line.comparisonMode === "auto" && (line.candidates.length > 0 ? (
            <>
              <h5 className="mt-4 font-semibold">
                Evidence-backed options at standard rates
              </h5>
              <ol className="mt-2 list-decimal space-y-3 pl-5 text-sm">
                {line.candidates.map(({ id, model, evidence, monthly }, rank) => (
                  <li key={id} className="min-w-0">
                    <strong>
                      {providers[model.provider]} · {model.label}
                    </strong>
                    {rank === 0 && <span className="ml-2 text-xs font-semibold text-primary">Recommended</span>}
                    <p>{dollars.format(monthly)}/month · {dollars.format(line.currentMonthly - monthly)} savings/month · Quality tier: {qualityTierLabels[evidence.quality]}</p>
                    <p className="text-muted-foreground">Trade-off: {evidence.tradeoff}</p>
                    <p className="text-muted-foreground">
                      Evidence: {evidence.summary}{" "}
                      <a
                        className="text-primary underline underline-offset-2"
                        href={evidence.source}
                      >
                        Task evidence for {model.label}
                      </a>
                    </p>
                    <a className="text-primary underline underline-offset-2" href={model.pricingSource}>Official pricing</a>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <p className="mt-4 text-sm text-slate-600">
              No catalog option qualifies for an evidence-backed comparison on
              this line.
            </p>
          ))}
          <PriceLinks line={line} />
        </section>
      ))}
      <p className="mt-4 text-xs text-slate-600">
        Pricing catalog checked {pricingDate}. Displayed values are rounded
        to cents after calculation.
      </p>
      <section className="mt-6 rounded-lg border border-primary/25 bg-accent/40 p-4 sm:p-5" aria-labelledby="save-report-title">
        <h4 id="save-report-title" className="text-base font-semibold">Save and share report</h4>
        <p className="mt-1 text-sm text-muted-foreground">
          The report above is ready. Enter your email to save it. Company, role, and monthly spend are optional. These details never appear on the public URL.
        </p>
        <form onSubmit={saveAndShare} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">
            Work email (required, private)
            <input
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              value={lead.email ?? ""}
              onChange={(event) => setLead({ ...lead, email: event.target.value })}
              className="control mt-1"
            />
          </label>
          <label className="text-sm font-medium">
            Company (private)
            <input
              type="text"
              autoComplete="organization"
              value={lead.company ?? ""}
              onChange={(event) => setLead({ ...lead, company: event.target.value || undefined })}
              className="control mt-1"
            />
          </label>
          <label className="text-sm font-medium">
            Role (private)
            <input
              type="text"
              autoComplete="organization-title"
              value={lead.role ?? ""}
              onChange={(event) => setLead({ ...lead, role: event.target.value || undefined })}
              className="control mt-1"
            />
          </label>
          <label className="text-sm font-medium">
            Monthly LLM spend (private)
            <select
              value={lead.spendBand ?? ""}
              onChange={(event) => setLead({ ...lead, spendBand: (event.target.value || undefined) as LeadFields["spendBand"] })}
              className="control mt-1"
            >
              <option value="">Prefer not to say</option>
              <option value="under-1k">Under $1,000</option>
              <option value="1k-10k">$1,000–$10,000</option>
              <option value="10k-50k">$10,000–$50,000</option>
              <option value="50k-plus">$50,000+</option>
              <option value="prefer-not-to-say">Prefer not to say</option>
            </select>
          </label>
          {legacySignup && (
            <label className="flex min-h-11 items-center gap-2 text-sm font-medium sm:col-span-2">
              <input type="checkbox" className="size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                checked={lead.priceDropAlert === true}
                onChange={(event) => { setLead({ ...lead, priceDropAlert: event.target.checked }); setSaveState("idle"); }} />
              <span>Tell me when prices drop for my stack <span className="block font-normal text-muted-foreground">Price monitoring is currently unavailable. You can still save your request.</span></span>
            </label>
          )}
          {alertsAvailable && (
            <fieldset disabled={saveState === "saving"} className="min-w-0 rounded-xl border border-border bg-background px-3 py-2 sm:col-span-2">
              <legend className="px-1 text-sm font-semibold">Price alerts</legend>
              {alertsPreview && <p className="text-xs text-muted-foreground">Local preview. Report saving and email are disabled.</p>}
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  className="size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  checked={!!preference}
                  onChange={(event) => changePreference(event.target.checked ? defaultPriceAlert : { enabled: false })}
                />
                {outcome === "price-drop" ? "Tell me when prices drop for my stack" : "Notify me when prices change for my stack"}
              </label>
              {preference && (
                <>
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.65fr)]">
                    <label className="min-w-0 text-sm font-medium">
                      Alert me when
                      <select
                        className="control mt-1"
                        value={preference.type}
                        onChange={(event) => changePreference(event.target.value === "percentage"
                          ? { ...preference, type: "percentage", threshold: 10 }
                          : { ...preference, type: "absolute", threshold: 50 })}
                      >
                        <option value="absolute">Monthly savings change ($)</option>
                        <option value="percentage">Savings change (%)</option>
                      </select>
                    </label>
                    <label className="min-w-0 text-sm font-medium">
                      Threshold
                      <select
                        className="control mt-1"
                        value={preference.threshold}
                        aria-describedby={preference.type === "percentage" ? "price-alert-percent-note" : undefined}
                        onChange={(event) => {
                          const value = Number(event.target.value);
                          if (preference.type === "absolute") {
                            const threshold = absoluteThresholds.find((preset) => preset === value);
                            if (threshold !== undefined) changePreference({ ...preference, threshold });
                          } else {
                            const threshold = percentageThresholds.find((preset) => preset === value);
                            if (threshold !== undefined) changePreference({ ...preference, threshold });
                          }
                        }}
                      >
                        {preference.type === "absolute"
                          ? absoluteThresholds.map((value) => <option key={value} value={value}>${"$"}{value}/month</option>)
                          : percentageThresholds.map((value) => <option key={value} value={value}>{value}%</option>)}
                      </select>
                    </label>
                  </div>
                  {preference.type === "percentage" && (
                    <p id="price-alert-percent-note" className="mt-2 text-xs text-muted-foreground">Percentage thresholds apply when previous monthly savings are above $0.</p>
                  )}
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      checked={preference.notifyOnRecommendationChange}
                      onChange={(event) => changePreference({ ...preference, notifyOnRecommendationChange: event.target.checked })}
                    />
                    Always notify me if the recommended model changes
                  </label>
                </>
              )}
            </fieldset>
          )}
          <div className="flex min-w-0 flex-wrap items-center gap-3 sm:col-span-2">
            <Button type="submit" className="min-h-11" disabled={alertsPreview || saveState === "saving"}>
              {saveState === "saving" ? "Saving…" : saveState === "success" ? "Saved" : (alertsAvailable && preference) || (legacySignup && lead.priceDropAlert) ? "Save report and sign up" : "Save and share report"}
            </Button>
            {saveState === "error" && (
              <span role="alert" className="min-w-0 flex-1 text-sm text-rose-800">{saveError}</span>
            )}
            {saveState === "success" && publicUrl && (
              <a className="min-w-0 break-all text-sm text-primary underline underline-offset-2" href={publicUrl}>
                Open public report
              </a>
            )}
          </div>
          {saveState === "success" && <p role="status" aria-live="polite" className="text-sm text-emerald-800 sm:col-span-2">{alertsAvailable && preference ? "Report saved with price alerts enabled. " : legacySignup && lead.priceDropAlert ? "Price-drop request and report saved. " : "Report saved. "}{emailDeliveryFailed ? "We couldn’t confirm email delivery. You can still open the report using the link above." : "The link contains modeled results only."}</p>}
        </form>
      </section>
    </section>
  );
}
