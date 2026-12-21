"use client";

import { useEffect, useMemo, useState, type ChangeEvent, type ComponentType } from "react";
import { ArrowRight, Check, ChevronDown, Code2, Copy, Database, FileText, Layers3, MessageCircle, type LucideProps } from "lucide-react";
import { Combobox } from "@base-ui/react/combobox";
import { Button } from "@/components/ui/button";
import { ProviderMark } from "@/components/ui/provider-mark";
import { catalogChecked, modelIds, models, providers } from "@/lib/model-registry";
import { estimateWidget, widgetInputSchema, widgetTasks, type WidgetInput, type WidgetTask } from "@/lib/widget-estimate";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const groups = Object.entries(providers).map(([provider, label]) => ({
  label,
  value: label,
  items: modelIds.filter((id) => models[id].provider === provider),
}));

const initial: WidgetInput = { currentModel: "gpt-6.3-astra", requests: 100_000, inputTokens: 1_000, outputTokens: 500, task: "chat" };
const taskLabels: Record<WidgetTask, string> = { chat: "Chat", rag: "RAG", summarization: "Summarization", classification: "Classification", code: "Code" };
const taskIcons: Record<WidgetTask, ComponentType<LucideProps>> = { chat: MessageCircle, rag: Database, summarization: FileText, classification: Layers3, code: Code2 };

export default function WidgetEstimator({ compact = false }: { compact?: boolean }) {
  const [input, setInput] = useState<WidgetInput>(initial);
  const [raw, setRaw] = useState({ requests: String(initial.requests), inputTokens: String(initial.inputTokens), outputTokens: String(initial.outputTokens) });
  const [error, setError] = useState("");
  const [result, setResult] = useState<ReturnType<typeof estimateWidget> | null>(null);
  const [copied, setCopied] = useState(false);
  const [embedOrigin, setEmbedOrigin] = useState("https://YOUR_DOMAIN");

  useEffect(() => {
    const frame = requestAnimationFrame(() => setEmbedOrigin(window.location.origin));
    return () => cancelAnimationFrame(frame);
  }, []);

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

  const embedCode = `<script src="${embedOrigin}/widget.js" data-meterline-widget data-height="620"></script>`;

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
        {widgetTasks.map((task) => { const Icon = taskIcons[task]; return <button key={task} type="button" className={input.task === task ? "is-active" : ""} aria-pressed={input.task === task} onClick={() => { setInput((current) => ({ ...current, task })); setResult(null); }}><Icon size={18} aria-hidden="true" />{taskLabels[task]}</button>; })}
      </div>
      <div className="widget-fields">
        <label>Current model
          <Combobox.Root items={groups} value={input.currentModel} onValueChange={(value) => { if (value) { setInput((current) => ({ ...current, currentModel: value as WidgetInput["currentModel"] })); setResult(null); } }} itemToStringLabel={(value: WidgetInput["currentModel"]) => models[value]?.label ?? "Choose a model"} itemToStringValue={(value: WidgetInput["currentModel"]) => value}>
            <Combobox.InputGroup className="relative mt-1.5">
              <Combobox.Input aria-label="Current model" className="control mt-0 pr-11" />
              <Combobox.Trigger aria-label="Open model list" className="absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center rounded-r-lg text-muted-foreground hover:text-foreground focus-visible:text-foreground"><ChevronDown size={16} aria-hidden="true" /></Combobox.Trigger>
            </Combobox.InputGroup>
            <Combobox.Portal><Combobox.Positioner className="z-40 mt-1 w-[var(--anchor-width)]" sideOffset={4}><Combobox.Popup className="max-h-72 overflow-auto rounded-xl border border-border bg-popover p-1.5 text-sm shadow-xl">
              <Combobox.Empty className="px-2.5 py-3 text-muted-foreground">No matching models.</Combobox.Empty>
              <Combobox.List>{(group: typeof groups[number]) => <Combobox.Group key={group.value} items={group.items}><Combobox.GroupLabel className="px-2.5 pb-1 pt-2 text-xs font-semibold text-primary">{group.label}</Combobox.GroupLabel><Combobox.Collection>{(id: WidgetInput["currentModel"]) => <Combobox.Item key={id} value={id} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 outline-none transition-colors data-highlighted:bg-accent data-selected:bg-accent/70"><ProviderMark provider={models[id].provider} size={17} className="shrink-0 text-primary" /><span className="truncate">{models[id].label}</span></Combobox.Item>}</Combobox.Collection></Combobox.Group>}</Combobox.List>
            </Combobox.Popup></Combobox.Positioner></Combobox.Portal>
          </Combobox.Root>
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
      {!compact && <div className="widget-embed-code"><div><h2>Embed code</h2><p>Add this lightweight estimator to a blog, docs page, or product. The script loads the isolated Meterline iframe for you.</p></div><code suppressHydrationWarning>{embedCode}</code><Button type="button" variant="outline" onClick={copyCode}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{copied ? "Copied" : "Copy embed code"}</Button><p className="widget-privacy">Optional: add <code>data-target=&quot;your-container-id&quot;</code> to mount into a specific element. Supported sizing attributes are <code>data-height</code> (240–1400px) and <code>data-width</code> (px or %).</p><p className="widget-privacy">No login. No AI calls. No stored workload data.</p></div>}
    </section>
  );
}
