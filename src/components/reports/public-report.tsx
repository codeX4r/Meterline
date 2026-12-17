import type { PublicReportSnapshot } from "@/lib/report-schema";

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

function Figures({
  currentMonthly,
  optimizedMonthly,
  monthlySavings,
  currentAnnual,
  optimizedAnnual,
  annualSavings,
}: PublicReportSnapshot["report"] | PublicReportSnapshot["report"]["lines"][number]) {
  return (
    <dl className="grid grid-cols-3 gap-3 text-sm">
      <div>
        <dt className="text-slate-600">Current / month</dt>
        <dd className="mt-1 font-semibold tabular-nums">{dollars.format(currentMonthly)}</dd>
      </div>
      <div>
        <dt className="text-slate-600">Scenario / month</dt>
        <dd className="mt-1 font-semibold tabular-nums">{dollars.format(optimizedMonthly)}</dd>
      </div>
      <div>
        <dt className="text-slate-600">Monthly savings</dt>
        <dd className="mt-1 font-semibold tabular-nums">{dollars.format(monthlySavings)}</dd>
      </div>
      <div>
        <dt className="text-slate-600">Current / year</dt>
        <dd className="mt-1 tabular-nums">{dollars.format(currentAnnual)}</dd>
      </div>
      <div>
        <dt className="text-slate-600">Scenario / year</dt>
        <dd className="mt-1 tabular-nums">{dollars.format(optimizedAnnual)}</dd>
      </div>
      <div>
        <dt className="text-slate-600">Annual savings</dt>
        <dd className="mt-1 tabular-nums">{dollars.format(annualSavings)}</dd>
      </div>
    </dl>
  );
}

export default function PublicReport({ snapshot }: { snapshot: PublicReportSnapshot }) {
  return (
    <main className="site-shell py-12 sm:py-20" aria-labelledby="public-report-title">
      <div className="mx-auto max-w-4xl">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Meterline</p>
        <h1 id="public-report-title" className="mt-3 text-3xl font-semibold tracking-tight sm:text-5xl">
          LLM savings report
        </h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          A read-only report snapshot. It contains modeled pricing results only; private lead details are not public.
        </p>
        <section className="workbench-panel mt-8" aria-labelledby="summary-title">
          <h2 id="summary-title" className="mb-5 text-xl font-semibold">Summary</h2>
          <Figures {...snapshot.report} />
        </section>
        <div className="mt-8 space-y-5">
          {snapshot.report.lines.map((line, index) => (
            <section key={index} className="rounded-lg border border-border bg-background p-4 sm:p-6" aria-labelledby={`line-${index + 1}`}>
              <h2 id={`line-${index + 1}`} className="text-lg font-semibold">Workload {index + 1}</h2>
              <p className="my-3 text-sm">
                {line.currentModel.label} → {line.comparisonModel.label}
                {line.routingModel ? ` · routing to ${line.routingModel.label}` : ""}
              </p>
              <dl className="mb-4 grid grid-cols-2 gap-3 text-sm text-slate-600 sm:grid-cols-4">
                <div><dt>Requests/month</dt><dd className="font-medium tabular-nums text-slate-950">{snapshot.workloads[index]?.requests.toLocaleString()}</dd></div>
                <div><dt>Input tokens/request</dt><dd className="font-medium tabular-nums text-slate-950">{snapshot.workloads[index]?.inputTokens.toLocaleString()}</dd></div>
                <div><dt>Output tokens/request</dt><dd className="font-medium tabular-nums text-slate-950">{snapshot.workloads[index]?.outputTokens.toLocaleString()}</dd></div>
                <div><dt>Task / quality</dt><dd className="font-medium text-slate-950">{snapshot.workloads[index]?.task} / {snapshot.workloads[index]?.quality}</dd></div>
              </dl>
              <Figures {...line} />
              {line.notices.length > 0 && (
                <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-amber-900">
                  {line.notices.map((notice) => <li key={notice}>{notice}</li>)}
                </ul>
              )}
              <p className="mt-4 text-xs text-slate-600">
                Pricing/catalog version: {snapshot.catalogChecked}. Calculated {new Date(snapshot.calculatedAt).toLocaleDateString("en-US")}.
              </p>
            </section>
          ))}
        </div>
        <p className="mt-6 text-xs text-slate-600">
          Public snapshot ID: <span className="font-mono">{snapshot.reportId}</span>
        </p>
      </div>
    </main>
  );
}
