"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowDownRight, Check, ChevronDown, Clipboard, ExternalLink, FileDown, Info, ShieldCheck, Sparkles } from "lucide-react";
import type { PublicReportSnapshot } from "@/lib/report-schema";
import { reportOutcome } from "@/lib/report-outcome";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const preciseMoney = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const number = new Intl.NumberFormat("en-US");
const fmt = (value: number) => money.format(value);
const fmtPrecise = (value: number) => preciseMoney.format(value);
const share = (value: number, total: number) => total > 0 ? Math.round(value / total * 100) : 0;
const qualityTierLabels = { frontier: "Frontier", balanced: "Balanced", economy: "Economy" } as const;
type Line = PublicReportSnapshot["report"]["lines"][number];

function lineSummary(line: Line) {
  if (line.comparisonMode === "keep-current") return `Current model retained · ${line.currentModel.label}`;
  if (line.comparisonMode === "specific-model") return `Manual comparison · ${line.currentModel.label} → ${line.comparisonModel.label}`;
  if (line.comparisonMode === "auto") return line.currentModel.id === line.comparisonModel.id
    ? `Automatic comparison · ${line.currentModel.label} retained`
    : `Automatic recommendation · ${line.currentModel.label} → ${line.comparisonModel.label}`;
  return `${line.currentModel.label} → ${line.comparisonModel.label}`;
}

function Metric({ label, value, detail, positive = false }: { label: string; value: string; detail: string; positive?: boolean }) {
  return <div className={`report-metric ${positive ? "report-metric-positive" : ""}`}><p>{label}</p><strong>{value}</strong><span>{detail}</span></div>;
}

function ComparisonBars({ current, optimized, currentLabel, optimizedLabel }: { current: number; optimized: number; currentLabel: string; optimizedLabel: string }) {
  const max = Math.max(current, optimized, 1);
  return <div className="comparison-bars" aria-label={`Monthly spend: ${currentLabel} ${fmtPrecise(current)}, ${optimizedLabel} ${fmtPrecise(optimized)}`}>
    {[[currentLabel, current, "current"], [optimizedLabel, optimized, "optimized"]].map(([label, value, tone]) => <div className="comparison-bar-row" key={label as string}><div className="comparison-bar-label"><span>{label}</span><strong>{fmt(value as number)}</strong></div><div className="comparison-bar-track"><span className={`comparison-bar-fill ${tone}`} style={{ width: `${Math.max(8, (value as number) / max * 100)}%` }} /></div></div>)}
  </div>;
}

function ImpactBars({ line, index }: { line: PublicReportSnapshot["report"]["lines"][number]; index: number }) {
  const items = [["Model switch", line.modelSavings], ["Batch processing", line.batchSavings], ["Prompt caching", line.cacheSavings], ["Smart routing", line.routingSavings], ["Committed capacity", line.committedSavings]] as const;
  const max = Math.max(...items.map(([, value]) => Math.abs(value)), 1);
  return <div className="impact-list" aria-label={`Savings contribution for workload ${index + 1}`}>{items.map(([label, value]) => <div className="impact-row" key={label}><div className="impact-copy"><span>{label}</span><strong>{fmt(value)}</strong></div><div className="impact-track"><span className={`impact-fill ${value > 0 ? "" : "muted"}`} style={{ width: `${value > 0 ? Math.max(2, value / max * 100) : 2}%` }} /></div></div>)}</div>;
}

function ModelSource({ model, current = false }: { model: PublicReportSnapshot["report"]["lines"][number]["currentModel"]; current?: boolean }) {
  return <div className="model-source"><div className="model-source-top"><span className={`model-dot ${current ? "current" : ""}`} /><strong>{model.label}</strong><span className="model-provider">{model.provider}</span></div><a href={model.pricingSource} target="_blank" rel="noreferrer">Pricing source <ExternalLink size={12} aria-hidden="true" /></a></div>;
}

function ModelOptions({ line }: { line: PublicReportSnapshot["report"]["lines"][number] }) {
  if (line.comparisonMode === "keep-current") return <section className="model-options" aria-label="Comparison preference">
    <h4>Current model retained</h4>
    <p>The scenario keeps {line.currentModel.label}. Model switch savings: {fmtPrecise(line.modelSavings)}. Eligible batch, caching, routing and committed capacity savings appear above.</p>
  </section>;
  if (line.comparisonMode === "specific-model") return <section className="model-options" aria-label="Manual comparison">
    <h4>Manual comparison</h4>
    <p>{line.currentModel.label}: {fmtPrecise(line.currentMonthly)}/month · {line.comparisonModel.label}: {fmtPrecise(line.primaryMonthly ?? line.currentMonthly - line.modelSavings)}/month at standard rates · {line.modelSavings >= 0 ? "Potential model savings" : "Additional model cost"}: {fmtPrecise(Math.abs(line.modelSavings))}/month.</p>
    {line.selectedEvidence ? <p>Quality tier: {qualityTierLabels[line.selectedEvidence.quality]}. Trade-off: {line.selectedEvidence.tradeoff} Evidence: {line.selectedEvidence.summary} <a href={line.selectedEvidence.source}>Task evidence</a>.</p>
      : <p>Quality tier: Unverified for this task. {line.comparisonModel.modelSource && <a href={line.comparisonModel.modelSource}>Model information</a>}</p>}
  </section>;
  return <section className="model-options" aria-label="Evidence-backed model options">
    <h4>Evidence-backed options at standard rates</h4>
    {line.comparisonMode === "auto" && line.selectedEvidence && line.comparisonModel.id !== line.currentModel.id && <p>Recommended model meets the selected quality requirement at the {qualityTierLabels[line.selectedEvidence.quality]} tier. {line.selectedEvidence.summary} <a href={line.selectedEvidence.source}>Task evidence</a>.</p>}
    {line.candidates?.length ? <ol>
      {line.candidates.map((candidate, rank) => <li key={candidate.model.id}>
        <strong>{candidate.model.provider} · {candidate.model.label}</strong>
        {rank === 0 && <span className="option-recommended">Recommended</span>}
        <p>{fmtPrecise(candidate.monthly)}/month · {fmtPrecise(candidate.monthlySavings)} savings/month · Quality tier: {qualityTierLabels[candidate.quality]}</p>
        <p>Trade-off: {candidate.tradeoff}</p>
        <p>Evidence: {candidate.evidenceSummary} <a href={candidate.evidenceSource}>Task evidence for {candidate.model.label}</a></p>
        <a href={candidate.model.pricingSource}>Official pricing</a>
      </li>)}
    </ol> : <p>No catalog option qualifies for an evidence-backed comparison on this line.</p>}
  </section>;
}

export default function PublicReport({ snapshot }: { snapshot: PublicReportSnapshot }) {
  const [copied, setCopied] = useState(false);
  const [active, setActive] = useState("overview");
  const report = snapshot.report;
  const saveRate = share(report.monthlySavings, report.currentMonthly);
  const firstLine = report.lines[0];
  const scrollTo = (id: string) => { setActive(id); document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const copyLink = async () => { await navigator.clipboard?.writeText(window.location.href); setCopied(true); window.setTimeout(() => setCopied(false), 1800); };

  return <div className="report-page">
    <header className="report-topbar"><Link className="report-brand" href="/" aria-label="Meterline home"><span className="report-brand-mark">{"//"}</span> Meterline</Link><div className="report-top-actions"><span className="report-readonly"><ShieldCheck size={14} /> Read-only analysis</span><button className="report-action" onClick={copyLink}>{copied ? <Check size={15} /> : <Clipboard size={15} />} {copied ? "Copied" : "Copy link"}</button><button className="report-action report-print" onClick={() => window.print()}><FileDown size={15} /> Export</button></div></header>
    <div className="report-nav-wrap"><nav className="report-nav" aria-label="Report sections">{["overview", "workloads", "assumptions"].map((item) => <button key={item} className={active === item ? "active" : ""} onClick={() => scrollTo(item)}>{item[0].toUpperCase() + item.slice(1)}</button>)}<span className="report-nav-date">Calculated {new Date(snapshot.calculatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}</span></nav></div>
    <main className="report-main" aria-labelledby="public-report-title">
      <section id="overview" className="report-hero report-anchor"><div className="report-eyebrow"><Sparkles size={14} /> Infrastructure cost analysis <span>•</span> {report.lines.length} workload{report.lines.length === 1 ? "" : "s"}</div><div className="report-hero-grid"><div><h1 id="public-report-title">A clearer view of<br /><em>AI spend.</em></h1><p className="report-lede">Your workloads modeled with the usage profile, pricing catalog, and task evidence available at calculation time.</p></div><div className="report-hero-result"><span>{report.monthlySavings >= 0 ? "Estimated monthly savings" : "Estimated monthly additional cost"}</span><strong>{fmt(Math.abs(report.monthlySavings))}</strong><div>{report.monthlySavings >= 0 ? <ArrowDownRight size={17} /> : <Info size={17} />} {Math.abs(saveRate)}% {report.monthlySavings >= 0 ? "lower" : "higher"} monthly spend</div></div></div></section>
      {reportOutcome(report.monthlySavings) === "meterline" && <aside className="my-5 rounded-xl border border-primary/30 bg-accent/50 p-5"><h2 className="font-semibold">Capture more with Meterline</h2><p className="mt-1 text-sm">Explore committed capacity for this stack. When selected, the scenario models a flat 20% discount on remaining spend; actual terms may differ.</p><Link className="mt-3 inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-2" href="/">Explore Meterline</Link></aside>}
      <section className="report-summary-card" aria-label="Report summary"><div className="summary-heading"><div><span className="section-kicker">Executive summary</span><h2>The scenario at a glance</h2></div><span className="verified-pill"><Check size={13} /> Catalog verified</span></div><div className="report-metrics"><Metric label="Current monthly" value={fmt(report.currentMonthly)} detail={`${fmt(report.currentAnnual)} / year`} /><Metric label="Scenario monthly" value={fmt(report.optimizedMonthly)} detail={`${fmt(report.optimizedAnnual)} / year`} positive={report.monthlySavings >= 0} /><Metric label={report.annualSavings >= 0 ? "Annual savings" : "Annual additional cost"} value={fmt(Math.abs(report.annualSavings))} detail={`${Math.abs(saveRate)}% ${report.annualSavings >= 0 ? "improvement" : "increase"}`} positive={report.annualSavings >= 0} /></div><div className="summary-visual"><div><p className="visual-label">Monthly spend comparison</p><ComparisonBars current={report.currentMonthly} optimized={report.optimizedMonthly} currentLabel="Current" optimizedLabel="Scenario" /></div><div className="summary-callout"><Info size={17} /><p><strong>What changed?</strong><br />{firstLine ? lineSummary(firstLine) : "The selected model mix"}. The scenario combines the applicable cost levers shown below.</p></div></div></section>
      <section id="workloads" className="report-section report-anchor"><div className="section-heading"><div><span className="section-kicker">Analysis detail</span><h2>Where the savings come from</h2></div><p>Each contribution is calculated independently, then combined into the scenario total.</p></div><div className="impact-summary"><div className="impact-summary-label"><span>Total modeled impact</span><strong>{fmt(report.monthlySavings)}<small> / month</small></strong></div><div className="impact-summary-track"><span style={{ width: `${Math.max(5, Math.abs(saveRate))}%` }} /></div><span className="impact-summary-note">{Math.abs(saveRate)}% {report.monthlySavings >= 0 ? "lower" : "higher"} than current monthly spend</span></div><div className="workload-stack">{report.lines.map((line, index) => <article className="workload-card" key={`${line.currentModel.id}-${index}`}><div className="workload-card-header"><div><span className="workload-index">0{index + 1}</span><h3>Workload {index + 1}</h3><p>{lineSummary(line)}{line.routingModel ? ` · routes to ${line.routingModel.label}` : ""}</p></div><div className="workload-save"><span>{line.monthlySavings >= 0 ? "Monthly savings" : "Monthly additional cost"}</span><strong>{fmt(Math.abs(line.monthlySavings))}</strong></div></div><div className="workload-grid"><div><div className="subsection-title">Spend profile</div><ComparisonBars current={line.currentMonthly} optimized={line.optimizedMonthly} currentLabel="Current" optimizedLabel="Scenario" /></div><div><div className="subsection-title">Savings contribution</div><ImpactBars line={line} index={index} /></div></div><div className="model-compare"><div><span className="subsection-title">Current model</span><ModelSource model={line.currentModel} current /></div><div className="model-arrow">→</div><div><span className="subsection-title">Scenario model</span><ModelSource model={line.comparisonModel} />{line.routingModel && <p className="routing-note">+ routes eligible traffic to {line.routingModel.label}</p>}</div></div><ModelOptions line={line} /><details className="workload-details"><summary>View workload inputs <ChevronDown size={16} /></summary><div className="input-grid">{[["Requests / month", number.format(snapshot.workloads[index]?.requests ?? 0)], ["Input tokens / request", number.format(snapshot.workloads[index]?.inputTokens ?? 0)], ["Output tokens / request", number.format(snapshot.workloads[index]?.outputTokens ?? 0)], ["Task / quality", `${snapshot.workloads[index]?.task ?? "—"} / ${snapshot.workloads[index]?.quality ?? "—"}`]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div></details>{line.notices.length > 0 && <div className="report-notices"><Info size={15} /><div>{line.notices.map((notice) => <p key={notice}>{notice}</p>)}</div></div>}</article>)}</div></section>
      <section id="assumptions" className="report-section report-anchor assumptions-section"><div className="section-heading"><div><span className="section-kicker">Trust the number</span><h2>Assumptions &amp; sources</h2></div><p>A transparent record of what this report used. No private lead details are included in this snapshot.</p></div><div className="assumptions-grid"><div className="assumptions-card"><h3>Calculation notes</h3><div className="assumption-row"><span>Pricing catalog checked</span><strong>{snapshot.catalogChecked}</strong></div><div className="assumption-row"><span>Calculated</span><strong>{new Date(snapshot.calculatedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC</strong></div><div className="assumption-row"><span>Annualization</span><strong>Monthly × 12</strong></div><p className="assumption-footnote">Displayed values are rounded to the nearest dollar. The estimate holds token volumes constant across models and applies only pricing and eligibility evidence available in the catalog.</p></div><div className="assumptions-card"><h3>Models evaluated</h3>{report.lines.map((line, index) => <div className="source-row" key={index}><span>Workload {index + 1}</span><div><strong>{line.currentModel.label}</strong><span>{line.comparisonMode === "keep-current" ? "Current model retained" : `→ ${line.comparisonModel.label}`}</span></div></div>)}</div></div><div className="report-integrity"><ShieldCheck size={18} /><div><strong>Snapshot integrity</strong><span>Public report ID <code>{snapshot.reportId}</code> · Schema v{snapshot.schemaVersion}</span></div></div></section>
    </main><footer className="report-footer"><Link className="report-brand" href="/"><span className="report-brand-mark">{"//"}</span> Meterline</Link><span>Engineering decisions, made clearer.</span><span className="report-footer-id">Report {snapshot.reportId.slice(0, 8)}…</span></footer>
  </div>;
}
