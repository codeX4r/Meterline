"use client";

import { useMemo, useState, type ChangeEvent } from "react";
import { ArrowRight, Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { catalogChecked, modelIds, models, providers } from "@/lib/model-registry";
import { estimateWidget, widgetInputSchema, widgetTasks, type WidgetInput, type WidgetTask } from "@/lib/widget-estimate";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const groups = Object.entries(providers).map(([provider, label]) => ({
  label,
  models: modelIds.filter((id) => models[id].provider === provider),
}));

const initial: WidgetInput = { currentModel: "gpt-6.3-astra", requests: 100_000, inputTokens: 1_000, outputTokens: 500, task: "chat" };
const taskLabels: Record<WidgetTask, string> = { chat: "Chat", rag: "RAG", summarization: "Summarization", classification: "Classification", code: "Code" };

export default function WidgetEstimator({ compact = false }: { compact?: boolean }) {
  const [input, setInput] = useState<WidgetInput>(initial);
  const [raw, setRaw] = useState({ requests: String(initial.requests), inputTokens: String(initial.inputTokens), outputTokens: String(initial.outputTokens) });
  const [error, setError] = useState("");
  const [result, setResult] = useState<ReturnType<typeof estimateWidget> | null>(null);
  const [copied, setCopied] = useState(false);

  function updateNumber(field: "requests" | "inputTokens" | "outputTokens", event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value;
    setRaw((current) => ({ ...current, [field]: value }));
    const parsed = Number(value);
    setInput((current) => ({ ...current, [field]: parsed }));
    setResult(null);
  }

  function estimate() {
    const parsed = widgetInputSchema.safeParse(input);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter valid workload values.");
      setResult(null);
      return;
    }
    setError("");
    setResult(estimateWidget(parsed.data));
  }

  const handoff = useMemo(() => {
    const params = new URLSearchParams({
      model: input.currentModel,
      requests: String(input.requests),
      inputTokens: String(input.inputTokens),
      outputTokens: String(input.outputTokens),
      task: input.task === "classification" ? "extraction" : input.task,
      source: "embed",
    });
    return `/?${params}`;
  }, [input]);

  const embedCode = `<iframe src="${typeof window === "undefined" ? "https://YOUR_DOMAIN" : window.location.origin}/widget/embed" loading="lazy" title="Meterline savings estimator" style="width:100%;min-height:620px;border:0"></iframe>`;

  async function copyCode() {
    await navigator.clipboard.writeText(embedCode);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <section className={`${compact ? "" : "site-shell "}widget-card`} aria-labelledby={compact ? "widget-title-embed" : "widget-title"}>
      <div className="widget-heading">
        <p className="eyebrow">Meterline <span>Embeddable widget</span></p>
        <h1 id={compact ? "widget-title-embed" : "widget-title"}>How much are you overpaying for LLM APIs?</h1>
        <p>Get a quick, private estimate of potential savings.</p>
      </div>
      <div className="widget-task-picker" aria-label="Workload type">
        {widgetTasks.map((task) => <button key={task} type="button" className={input.task === task ? "is-active" : ""} aria-pressed={input.task === task} onClick={() => { setInput((current) => ({ ...current, task })); setResult(null); }}>{taskLabels[task]}</button>)}
      </div>
      <div className="widget-fields">
        <label>Current model
          <select className="control" value={input.currentModel} onChange={(event) => { setInput((current) => ({ ...current, currentModel: event.target.value as WidgetInput["currentModel"] })); setResult(null); }}>
            {groups.map((group) => <optgroup key={group.label} label={group.label}>{group.models.map((id) => <option key={id} value={id}>{models[id].label}</option>)}</optgroup>)}
          </select>
        </label>
        <label>Requests / month<input className="control" type="number" min="1" max={1_000_000_000} value={raw.requests} onChange={(event) => updateNumber("requests", event)} /></label>
        <label>Average input tokens<input className="control" type="number" min="1" max="1050000" value={raw.inputTokens} onChange={(event) => updateNumber("inputTokens", event)} /></label>
        <label>Average output tokens<input className="control" type="number" min="0" max="1050000" value={raw.outputTokens} onChange={(event) => updateNumber("outputTokens", event)} /></label>
      </div>
      <Button type="button" className="min-h-11 px-5" onClick={estimate}>Estimate savings <ArrowRight aria-hidden="true" /></Button>
      {error && <p className="field-error mt-3" role="alert">{error}</p>}
      {result && <div className="widget-result" role="status" aria-live="polite">
        <div><span>Potential savings</span><strong>{result.potentialSavings > 0 ? `${money.format(result.potentialSavings)} / month` : "Run full analysis"}</strong></div>
        <div><span>Best alternative</span><strong>{result.alternative?.label ?? "Run full analysis to find evidence-backed alternatives."}</strong></div>
        <small>Pricing checked {catalogChecked}</small>
        <div className="widget-provider-results"><span>Evidence-backed options by provider</span><div>{result.providerAlternatives.map(({ provider, model }) => <p key={provider}><b>{providers[provider as keyof typeof providers]}</b><strong>{model?.label ?? "No verified fit for this task"}</strong></p>)}</div></div>
      </div>}
      <p className="widget-privacy">Calculated locally. Nothing is stored.</p>
      {!compact && <div className="widget-handoff">
        <a className="action action-primary" href={handoff}>Run full Meterline analysis <ArrowRight size={16} aria-hidden="true" /></a>
        <p>Complete task type, quality, and pricing options in the full analyzer.</p>
      </div>}
      {compact && <div className="widget-handoff"><a className="action action-primary" href={handoff}>Run full Meterline analysis <ArrowRight size={16} aria-hidden="true" /></a></div>}
      {!compact && <div className="widget-embed-code"><div><h2>Embed code</h2><p>Add this lightweight estimator to a blog, docs page, or product.</p></div><code>{embedCode}</code><Button type="button" variant="outline" onClick={copyCode}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{copied ? "Copied" : "Copy embed code"}</Button><p className="widget-privacy">No login. No AI calls. No stored workload data.</p></div>}
    </section>
  );
}
