"use client";

import { useState, type FormEvent } from "react";
import {
  batchSource,
  estimateSavings,
  maxInputTokens,
  maxOutputTokens,
  modelIds,
  models,
  type ModelId,
} from "@/lib/cost-engine";

const controlClass =
  "mt-2 block w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-white focus-visible:outline-2 focus-visible:outline-teal-300";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const numericFields = [
  { name: "requests", label: "Requests per month", min: 1, max: 1_000_000_000, example: "100000" },
  { name: "inputTokens", label: "Average input tokens per request", min: 1, max: maxInputTokens, example: "2000" },
  { name: "outputTokens", label: "Average billable output tokens per request", min: 0, max: maxOutputTokens, example: "500" },
  { name: "cachedPercent", label: "Estimated cached input on online requests (%)", min: 0, max: 100, defaultValue: 0 },
  { name: "batchPercent", label: "Requests that can wait up to 24 hours (%)", min: 0, max: 100, defaultValue: 0 },
] as const;

export default function WorkloadAnalyzer() {
  const [report, setReport] = useState<ReturnType<typeof estimateSavings> | null>(null);

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const currentModel = form.get("currentModel") as ModelId;
    const comparisonModel = (form.get("comparisonModel") || currentModel) as ModelId;

    setReport(estimateSavings({
      currentModel,
      comparisonModel,
      requests: Number(form.get("requests")),
      inputTokens: Number(form.get("inputTokens")),
      outputTokens: Number(form.get("outputTokens")),
      cachedPercent: Number(form.get("cachedPercent")),
      batchPercent: Number(form.get("batchPercent")),
    }));
  }

  return (
    <section id="analyzer" aria-labelledby="analyzer-title" className="mx-auto max-w-6xl scroll-mt-8 px-6 pb-24 md:px-12">
      <h2 id="analyzer-title" className="text-3xl font-bold text-white">Analyze your LLM costs</h2>
      <p className="mt-2 text-slate-300">Estimate the cost of one OpenAI text workload in USD.</p>
      <form onSubmit={calculate} onChange={() => setReport(null)} className="mt-6 rounded-2xl border border-white/10 bg-slate-900 p-5 sm:p-8">
        <div className="grid gap-5 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-200">
            Current model
            <select name="currentModel" className={controlClass}>
              {modelIds.map((id) => <option key={id} value={id}>{models[id].label}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium text-slate-200">
            Compare with
            <select name="comparisonModel" className={controlClass}>
              <option value="">Keep current model</option>
              {modelIds.map((id) => <option key={id} value={id}>{models[id].label}</option>)}
            </select>
          </label>
          {numericFields.map((field) => (
            <label key={field.name} className="text-sm font-medium text-slate-200">
              {field.label}
              <input
                name={field.name}
                type="number"
                required
                min={field.min}
                max={field.max}
                step={1}
                placeholder={"example" in field ? field.example : undefined}
                defaultValue={"defaultValue" in field ? field.defaultValue : undefined}
                className={controlClass}
              />
            </label>
          ))}
        </div>
        <p className="mt-5 max-w-3xl text-sm text-slate-300">
          Include reasoning tokens in billable output. Estimate the share of online input tokens that actually hit the cache, leaving it at zero if unknown. If you compare models, validate the candidate on your workload.
        </p>
        <button type="submit" className="mt-6 rounded-xl bg-teal-400 px-6 py-3 font-semibold text-slate-950 hover:bg-teal-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-300">
          Calculate savings
        </button>
      </form>

      <div aria-live="polite">
        {report && (
          <section aria-labelledby="report-title" className="mt-6 rounded-2xl border border-teal-400/25 bg-slate-900 p-5 text-slate-200 sm:p-8">
            <h3 id="report-title" className="text-xl font-semibold text-white">Savings report</h3>
            <dl className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {([
                ["Current monthly spend", report.currentMonthly],
                ["Scenario monthly spend", report.optimizedMonthly],
                ["Monthly savings", report.monthlySavings],
                ["Annual savings", report.annualSavings],
              ] as const).map(([label, value]) => (
                <div key={label} className="min-w-0 rounded-xl bg-slate-800 p-4">
                  <dt className="text-sm text-slate-300">{label}</dt>
                  <dd className="mt-1 break-words text-xl font-semibold text-white">{usd.format(value)}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-5">
              {report.currentModel.label} → {report.comparisonModel.label}
            </p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
              <li>Model price difference at standard rates: {usd.format(report.modelSavings)}</li>
              <li>Batch discount on eligible traffic at the comparison model’s rates: {usd.format(report.batchSavings)}</li>
              <li>Cache discount on the remaining online traffic: {usd.format(report.cacheSavings)}</li>
            </ol>
            <p className="mt-4 text-sm text-slate-300">
              The baseline uses uncached standard text rates. Both estimates use the same token volumes and standard global pricing up to 272,000 input tokens per request. Annual savings assume steady usage.
            </p>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm text-teal-300">
              {[...new Set([report.currentModel, report.comparisonModel])].map((model) => (
                <li key={model.label}><a className="underline" href={model.source}>{model.label} pricing</a></li>
              ))}
              <li><a className="underline" href={batchSource}>OpenAI Batch pricing</a></li>
            </ul>
          </section>
        )}
      </div>
    </section>
  );
}
