"use client";

import { use, useRef, useState, type FormEvent } from "react";
import { browser } from "react-dom";
import { z } from "zod";
import { estimateReport, maxRequests, qualityLabels, taskLabels, tokenProblem, type Workload } from "@/lib/cost-engine";
import { catalogChecked, modelIds, models, providers, type ModelId, type Provider, type Quality, type Task } from "@/lib/model-registry";
import SavingsReport from "./savings-report";

const numericFields = [
  { name: "requests", label: "Requests per month", min: 1, max: maxRequests, step: 1 },
  { name: "inputTokens", label: "Average input tokens per request", min: 1, max: 1_050_000, step: 1 },
  { name: "outputTokens", label: "Average billable output tokens per request", min: 0, max: 1_050_000, step: 1, hint: "Include billed reasoning tokens." },
  { name: "prefixPercent", label: "Repeated input prefix (%)", min: 0, max: 100, step: "any", hint: "What share of input tokens is an identical prefix across requests?" },
  { name: "cacheHitPercent", label: "Estimated cache-hit share of that prefix (%)", min: 0, max: 100, step: "any", hint: "Use measured hits or enter a scenario assumption. Leave at 0 when unknown." },
  { name: "batchPercent", label: "Requests that can wait up to 24 hours (%)", min: 0, max: 100, step: "any" },
  { name: "routingPercent", label: "Online requests eligible for routing (%)", min: 0, max: 100, step: "any", hint: "Include only requests you can identify and validate on a smaller model." },
] as const;

type NumericField = (typeof numericFields)[number]["name"];
type RowErrors = Partial<Record<NumericField | "comparisonModel", string>>;

const maxRows = 50;
const storageKey = "meterline.workloads.v1";
const draftSchema = z.object({
  id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER - maxRows),
  currentModel: z.enum(modelIds),
  comparisonModel: z.union([z.enum(modelIds), z.literal("auto"), z.literal("")]),
  task: z.enum(["chat", "extraction", "summarization", "code", "rag", "agentic"]),
  quality: z.enum(["frontier", "balanced", "economy"]),
  committed: z.boolean(),
  requests: z.string().max(32),
  inputTokens: z.string().max(32),
  outputTokens: z.string().max(32),
  prefixPercent: z.string().max(32),
  cacheHitPercent: z.string().max(32),
  batchPercent: z.string().max(32),
  routingPercent: z.string().max(32),
});

type Draft = z.infer<typeof draftSchema>;

const controlClass = "mt-2 min-h-11 w-full min-w-0 rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-white focus-visible:outline-2 focus-visible:outline-teal-300 aria-invalid:border-rose-400";
const buttonClass = "min-h-11 rounded-lg px-4 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-300";
const secondaryButton = `${buttonClass} border border-slate-500 text-slate-100 hover:bg-slate-800 disabled:opacity-50`;

function newDraft(id: number): Draft {
  return {
    id, currentModel: "gpt-5.4", comparisonModel: "auto", task: "chat", quality: "balanced",
    committed: false, requests: "", inputTokens: "", outputTokens: "",
    prefixPercent: "0", cacheHitPercent: "0", batchPercent: "0", routingPercent: "0",
  };
}

function loadDrafts() {
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored) {
      const result = z.array(draftSchema).min(1).max(maxRows).safeParse(JSON.parse(stored));
      if (result.success && new Set(result.data.map((row) => row.id)).size === result.data.length) return result.data;
    }
  } catch {
    // Blocked storage and malformed JSON both fall back to a usable form.
  }
  return [newDraft(1)];
}

function validateDraft(row: Draft): { errors: RowErrors; workload: Workload } {
  const errors: RowErrors = {};
  const parsed = {} as Record<NumericField, number>;
  for (const field of numericFields) {
    const raw = row[field.name];
    const value = Number(raw);
    parsed[field.name] = value;
    if (raw.trim() === "" || !Number.isFinite(value) || value < field.min || value > field.max || (field.step === 1 && !Number.isInteger(value))) {
      errors[field.name] = `Enter ${field.step === 1 ? "a whole number" : "a number"} from ${field.min.toLocaleString("en-US")} to ${field.max.toLocaleString("en-US")}.`;
    }
  }

  if (!errors.inputTokens && !errors.outputTokens) {
    const current = models[row.currentModel];
    const { inputTokens, outputTokens } = parsed;
    const problem = tokenProblem(current, inputTokens, outputTokens);
    if (problem) {
      const exceedsOutput = current.maxOutput !== null && outputTokens > current.maxOutput;
      errors[exceedsOutput ? "outputTokens" : "inputTokens"] = problem;
    }
    if (row.comparisonModel && row.comparisonModel !== "auto") {
      const comparisonProblem = tokenProblem(models[row.comparisonModel], inputTokens, outputTokens);
      if (comparisonProblem) errors.comparisonModel = comparisonProblem;
    }
  }

  return {
    errors,
    workload: {
      ...parsed,
      currentModel: row.currentModel,
      comparisonModel: row.comparisonModel || undefined,
      task: row.task,
      quality: row.quality,
      committed: row.committed,
    },
  };
}

function WorkloadFields({ row, number, errors, update, remove }: {
  row: Draft;
  number: number;
  errors?: RowErrors;
  update: (patch: Partial<Draft>) => void;
  remove?: () => void;
}) {
  const provider = models[row.currentModel].provider;
  const comparisonError = errors?.comparisonModel;

  return (
    <fieldset className="min-w-0 rounded-xl border border-slate-700 px-4 pb-4 pt-2 sm:px-5">
      <legend className="px-2 font-semibold text-white">Workload {number}</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="min-w-0 text-sm font-medium text-slate-200">
          Provider
          <select name="provider" value={provider} className={controlClass} onChange={(event) => {
            const next = modelIds.find((id) => models[id].provider === event.target.value);
            if (next) update({ currentModel: next });
          }}>
            {Object.entries(providers).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-sm font-medium text-slate-200">
          Current model
          <select name="currentModel" value={row.currentModel} className={controlClass} onChange={(event) => update({ currentModel: event.target.value as ModelId })}>
            {modelIds.filter((id) => models[id].provider === provider).map((id) => <option key={id} value={id}>{models[id].label}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-sm font-medium text-slate-200">
          Task type
          <select name="task" value={row.task} className={controlClass} onChange={(event) => update({ task: event.target.value as Task })}>
            {Object.entries(taskLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-sm font-medium text-slate-200">
          Quality requirement
          <select name="quality" value={row.quality} className={controlClass} onChange={(event) => update({ quality: event.target.value as Quality })}>
            {Object.entries(qualityLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-sm font-medium text-slate-200 sm:col-span-2">
          Compare with
          <select
            name="comparisonModel"
            id={`workload-${row.id}-comparisonModel`}
            value={row.comparisonModel}
            aria-invalid={Boolean(comparisonError)}
            aria-describedby={comparisonError ? `workload-${row.id}-comparison-error` : undefined}
            className={controlClass}
            onChange={(event) => update({ comparisonModel: event.target.value as Draft["comparisonModel"] })}
          >
            <option value="auto">Find an evidence-backed option</option>
            <option value="">Keep current model</option>
            {(Object.entries(providers) as [Provider, string][]).map(([id, label]) => (
              <optgroup key={id} label={label}>
                {modelIds.filter((model) => models[model].provider === id).map((model) => (
                  <option key={model} value={model}>{models[model].label}</option>
                ))}
              </optgroup>
            ))}
          </select>
          {comparisonError && <span id={`workload-${row.id}-comparison-error`} className="mt-1 block text-rose-300">{comparisonError}</span>}
        </label>
        {numericFields.map((field) => {
          const id = `workload-${row.id}-${field.name}`;
          const error = errors?.[field.name];
          const hint = "hint" in field ? field.hint : undefined;
          const description = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
          return (
            <div key={field.name} className="min-w-0 text-sm">
              <label htmlFor={id} className="font-medium text-slate-200">{field.label}</label>
              <input
                id={id}
                name={field.name}
                type="number"
                inputMode={field.step === 1 ? "numeric" : "decimal"}
                autoComplete="off"
                required
                min={field.min}
                max={field.max}
                step={field.step}
                value={row[field.name]}
                aria-invalid={Boolean(error)}
                aria-describedby={description || undefined}
                onChange={(event) => update({ [field.name]: event.target.value })}
                className={controlClass}
              />
              {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-slate-300">{hint}</p>}
              {error && <p id={`${id}-error`} className="mt-1 text-rose-300">{error}</p>}
            </div>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex min-h-11 items-center gap-2 text-sm text-slate-200">
          <input type="checkbox" name="committed" checked={row.committed} onChange={(event) => update({ committed: event.target.checked })} className="size-4 accent-teal-400" />
          Include the assumed 20% committed-capacity discount
        </label>
        {remove && (
          <button type="button" onClick={remove} className={secondaryButton} aria-label={`Remove workload ${number}`}>
            Remove
          </button>
        )}
      </div>
    </fieldset>
  );
}

export default function WorkloadAnalyzer() {
  use(browser("Workload drafts are stored in this browser."));
  const [rows, setRows] = useState(loadDrafts);
  const nextId = useRef(Math.max(...rows.map((row) => row.id)) + 1);
  const [errors, setErrors] = useState<Record<number, RowErrors>>({});
  const [report, setReport] = useState<ReturnType<typeof estimateReport> | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [removed, setRemoved] = useState<{ row: Draft; index: number } | null>(null);
  const [status, setStatus] = useState("");
  const addButton = useRef<HTMLButtonElement>(null);

  function updateRows(next: Draft[]) {
    setRows(next);
    setReport(null);
    setErrors({});
    setStatus("");
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }

  function addRow() {
    if (rows.length >= maxRows) return;
    const row = newDraft(nextId.current++);
    updateRows([...rows, row]);
    requestAnimationFrame(() => document.getElementById(`workload-${row.id}-requests`)?.focus());
  }

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const checked = rows.map(validateDraft);
    const issues = Object.fromEntries(rows.flatMap((row, index) =>
      Object.keys(checked[index].errors).length ? [[row.id, checked[index].errors]] : []
    ));
    setErrors(issues);
    if (Object.keys(issues).length) {
      setReport(null);
      setStatus("Correct the highlighted workload fields, then calculate again.");
      requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }

    setReport(estimateReport(checked.map(({ workload }) => workload)));
    setStatus("Savings report ready.");
  }

  return (
    <>
      <form noValidate onSubmit={calculate} className="mt-6 space-y-5 rounded-2xl border border-white/10 bg-slate-900 p-4 sm:p-8">
        {rows.map((row, index) => (
          <WorkloadFields key={row.id} row={row} number={index + 1} errors={errors[row.id]}
            update={(patch) => {
              updateRows(rows.map((entry) => entry.id === row.id ? { ...entry, ...patch } : entry));
            }}
            remove={rows.length < 2 ? undefined : () => {
              updateRows(rows.filter((entry) => entry.id !== row.id));
              setRemoved({ row, index });
              addButton.current?.focus();
            }}
          />
        ))}
        <div className="flex flex-wrap gap-3">
          <button ref={addButton} type="button" onClick={addRow} className={secondaryButton} disabled={rows.length >= maxRows}>Add workload</button>
          <button type="submit" className={`${buttonClass} bg-teal-400 text-slate-950 hover:bg-teal-300`}>Calculate savings</button>
          {removed && rows.length < maxRows && (
            <button type="button" className={secondaryButton} onClick={() => {
              const next = [...rows];
              next.splice(removed.index, 0, removed.row);
              updateRows(next);
              setRemoved(null);
              requestAnimationFrame(() => document.getElementById(`workload-${removed.row.id}-requests`)?.focus());
            }}>Undo removal</button>
          )}
        </div>
        <p className="text-sm text-slate-300">Draft stays in this browser. USD text-token rates checked {catalogChecked}.</p>
        {rows.length >= maxRows && <p className="text-sm text-slate-300">This draft has reached the {maxRows}-workload limit.</p>}
        {storageError && <p role="status" className="text-sm text-amber-200">Browser storage is unavailable. This draft may be lost on reload.</p>}
        <p role="status" className={Object.keys(errors).length ? "text-sm text-rose-300" : "sr-only"}>{status}</p>
      </form>
      {report && <SavingsReport report={report} />}
    </>
  );
}
