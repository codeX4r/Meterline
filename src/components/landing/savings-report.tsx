import { estimateReport, qualityLabels } from "@/lib/cost-engine";
import { catalogChecked, providers } from "@/lib/model-registry";

type Report = ReturnType<typeof estimateReport>;
type Line = Report["lines"][number];
type Figures = Pick<Report, "currentMonthly" | "optimizedMonthly" | "monthlySavings" | "currentAnnual" | "optimizedAnnual" | "annualSavings">;

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const levers = [
  ["modelSavings", "Model switch at standard rates"],
  ["batchSavings", "Batch discount on eligible requests"],
  ["cacheSavings", "Net cache savings on online requests"],
  ["routingSavings", "Net routing savings on eligible online requests"],
  ["committedSavings", "Assumed 20% committed-capacity discount"],
] as const;

function FiguresTable({ figures, label }: { figures: Figures; label: string }) {
  return (
    <table aria-label={label} className="w-full table-fixed text-left text-xs tabular-nums [overflow-wrap:anywhere] sm:text-sm">
      <thead className="text-slate-300">
        <tr><th scope="col" className="w-1/4 py-2 pr-2">Spend</th><th scope="col" className="p-2 text-right">Monthly</th><th scope="col" className="py-2 pl-2 text-right">Annual</th></tr>
      </thead>
      <tbody className="divide-y divide-slate-700">
        <tr><th scope="row" className="py-2 pr-2 font-medium">Current</th><td className="p-2 text-right">{dollars.format(figures.currentMonthly)}</td><td className="py-2 pl-2 text-right">{dollars.format(figures.currentAnnual)}</td></tr>
        <tr><th scope="row" className="py-2 pr-2 font-medium">Scenario</th><td className="p-2 text-right">{dollars.format(figures.optimizedMonthly)}</td><td className="py-2 pl-2 text-right">{dollars.format(figures.optimizedAnnual)}</td></tr>
        <tr className="font-semibold"><th scope="row" className="py-2 pr-2">Savings</th><td className="p-2 text-right">{dollars.format(figures.monthlySavings)}</td><td className="py-2 pl-2 text-right">{dollars.format(figures.annualSavings)}</td></tr>
      </tbody>
    </table>
  );
}

function Contributions({ lines }: { lines: Line[] }) {
  return (
    <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
      {levers.map(([key, label]) => (
        <li key={key}>{label} <strong className="ml-1 tabular-nums">{dollars.format(lines.reduce((total, line) => total + line[key], 0))}</strong></li>
      ))}
    </ol>
  );
}

function PriceLinks({ line }: { line: Line }) {
  const selected = [line.currentModel, line.comparisonModel, line.routingModel].filter((model) => model !== undefined);
  const pricing = new Map(selected.map((model) => [model.pricingSource, `${providers[model.provider]} token pricing`]));
  pricing.set(line.comparisonModel.batch.source, pricing.get(line.comparisonModel.batch.source) ?? "Batch billing rules");
  pricing.set(line.comparisonModel.cache.source, pricing.get(line.comparisonModel.cache.source) ?? "Prompt caching rules");
  return (
    <ul aria-label="Pricing references" className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-teal-300">
      {[...pricing].map(([url, label]) => <li key={url}><a className="underline underline-offset-2 hover:text-teal-100" href={url}>{label}</a></li>)}
    </ul>
  );
}

export default function SavingsReport({ report }: { report: Report }) {
  return (
    <section aria-labelledby="report-title" className="mt-6 min-w-0 rounded-2xl border border-teal-400/25 bg-slate-900 p-4 text-slate-100 sm:p-8">
      <h3 id="report-title" className="text-2xl font-semibold text-white">Savings report</h3>
      <p className="my-3 text-sm text-slate-300">
        Baseline uses uncached standard text rates. Annual figures assume steady usage. Forecasts hold token volumes constant across models.
      </p>
      <FiguresTable figures={report} label="Total spend and savings" />
      <h4 className="mt-5 font-semibold">Total monthly contributions in application order</h4>
      <Contributions lines={report.lines} />
      <p className="mt-3 text-sm text-slate-300">
        Batch traffic stays on the scenario model. Cache pricing applies to its online traffic, and routing replaces the applicable share of that net online cost with uncached small-model spend. The optional Meterline discount applies last to the remaining scenario spend.
      </p>
      {report.monthlySavings < 50 && <p className="mt-3 text-sm text-slate-300">Estimated savings are under $50 per month for these inputs.</p>}
      {report.lines.map((line, index) => (
        <section key={index} className="mt-5 min-w-0 rounded-xl border border-slate-700 p-3 sm:p-5">
          <h4 className="font-semibold text-white">Workload {index + 1}</h4>
          <p className="my-2 break-words text-sm text-slate-200">
            {line.comparisonModel === line.currentModel ? `Keep ${line.currentModel.label}` : `${line.currentModel.label} → ${line.comparisonModel.label}`}
            {line.routingModel ? ` · Route eligible requests to ${line.routingModel.label}` : ""}
          </p>
          <FiguresTable figures={line} label={`Workload ${index + 1} spend and savings`} />
          <Contributions lines={[line]} />
          {line.notices.length > 0 && (
            <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-amber-200">{line.notices.map((note) => <li key={note}>{note}</li>)}</ul>
          )}
          {line.candidates.length > 0 ? (
            <>
              <h5 className="mt-4 font-semibold">Evidence-backed options at standard rates</h5>
              <ul className="mt-2 space-y-2 text-sm">
                {line.candidates.map(({ id, model, evidence, monthly }) => (
                  <li key={id} className="min-w-0">
                    <strong>{providers[model.provider]} · {model.label}</strong> · {dollars.format(monthly)}/mo · {qualityLabels[evidence.quality]}
                    <p className="text-slate-300">{evidence.summary} <a className="text-teal-300 underline underline-offset-2" href={evidence.source}>Task evidence for {model.label}</a></p>
                  </li>
                ))}
              </ul>
            </>
          ) : <p className="mt-4 text-sm text-slate-300">No catalog option qualifies for an evidence-backed comparison on this line.</p>}
          <PriceLinks line={line} />
        </section>
      ))}
      <p className="mt-4 text-xs text-slate-300">Pricing catalog checked {catalogChecked}. Displayed values are rounded to cents after calculation.</p>
    </section>
  );
}
