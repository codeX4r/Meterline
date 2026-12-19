"use client";

import { use, useRef, useState, type FormEvent } from "react";
import { browser } from "react-dom";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  ArrowRight,
  ChevronDown,
  Plus,
  SlidersHorizontal,
  Undo2,
} from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  estimateReport,
  maxRequests,
  qualityLabels,
  taskLabels,
  tokenProblem,
  type Workload,
} from "@/lib/cost-engine";
import {
  catalogChecked,
  modelIds,
  models,
  providers,
  type ModelId,
  type Provider,
  type Quality,
  type Task,
} from "@/lib/model-registry";
import {
  inferredFieldNames,
  intakeFieldLabels,
  type IntakeOutput,
  type InferredField,
} from "@/lib/intake-schema";
import SavingsReport from "./savings-report";

const numericFields = [
  {
    name: "requests",
    label: "Requests per month",
    min: 1,
    max: maxRequests,
    step: 1,
  },
  {
    name: "inputTokens",
    label: "Average input tokens per request",
    min: 1,
    max: 1_050_000,
    step: 1,
  },
  {
    name: "outputTokens",
    label: "Average billable output tokens per request",
    min: 0,
    max: 1_050_000,
    step: 1,
    hint: "Include billed reasoning tokens.",
  },
  {
    name: "prefixPercent",
    label: "Repeated input prefix (%)",
    min: 0,
    max: 100,
    step: "any",
    hint: "What share of input tokens is an identical prefix across requests?",
  },
  {
    name: "cacheHitPercent",
    label: "Estimated cache-hit share of that prefix (%)",
    min: 0,
    max: 100,
    step: "any",
    hint: "Use measured hits or enter a scenario assumption. Leave at 0 when unknown.",
  },
  {
    name: "batchPercent",
    label: "Requests that can wait up to 24 hours (%)",
    min: 0,
    max: 100,
    step: "any",
  },
  {
    name: "routingPercent",
    label: "Online requests eligible for routing (%)",
    min: 0,
    max: 100,
    step: "any",
    hint: "Include only requests you can identify and validate on a smaller model.",
  },
] as const;

type NumericField = (typeof numericFields)[number]["name"];
type RowErrors = Partial<
  Record<NumericField | "currentModel" | "task" | "quality" | "comparisonModel", string>
>;

const maxRows = 50;
const storageKey = "meterline.workloads.v1";
const draftSchema = z.object({
  id: z
    .number()
    .int()
    .positive()
    .max(Number.MAX_SAFE_INTEGER - maxRows),
  currentModel: z.union([z.enum(modelIds), z.literal("")]),
  comparisonModel: z.union([
    z.enum(modelIds),
    z.literal("auto"),
    z.literal(""),
  ]),
  task: z.union([
    z.enum(["chat", "extraction", "summarization", "code", "rag", "agentic"]),
    z.literal(""),
  ]),
  quality: z.union([z.enum(["frontier", "balanced", "economy"]), z.literal("")]),
  committed: z.boolean(),
  requests: z.string().max(32),
  inputTokens: z.string().max(32),
  outputTokens: z.string().max(32),
  prefixPercent: z.string().max(32),
  cacheHitPercent: z.string().max(32),
  batchPercent: z.string().max(32),
  routingPercent: z.string().max(32),
  inferredFields: z.array(z.enum(inferredFieldNames)).default([]),
});

type Draft = z.infer<typeof draftSchema>;

const controlClass = "control";
const buttonClass = "min-h-11 px-4 py-2 font-semibold";

function newDraft(id: number): Draft {
  return {
    id,
    currentModel: "gpt-5.4",
    comparisonModel: "auto",
    task: "chat",
    quality: "balanced",
    committed: false,
    requests: "",
    inputTokens: "",
    outputTokens: "",
    prefixPercent: "0",
    cacheHitPercent: "0",
    batchPercent: "0",
    routingPercent: "0",
    inferredFields: [],
  };
}

function loadDrafts() {
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored) {
      const result = z
        .array(draftSchema)
        .min(1)
        .max(maxRows)
        .safeParse(JSON.parse(stored));
      if (
        result.success &&
        new Set(result.data.map((row) => row.id)).size === result.data.length
      )
        return result.data;
    }
  } catch {
    // Blocked storage and malformed JSON both fall back to a usable form.
  }
  return [newDraft(1)];
}

function validateDraft(row: Draft): { errors: RowErrors; workload: Workload } {
  const errors: RowErrors = {};
  if (!row.currentModel) errors.currentModel = "Choose the current model.";
  if (!row.task) errors.task = "Choose a task type.";
  if (!row.quality) errors.quality = "Choose a quality requirement.";
  const parsed = {} as Record<NumericField, number>;
  for (const field of numericFields) {
    const raw = row[field.name];
    const value = Number(raw);
    parsed[field.name] = value;
    if (
      raw.trim() === "" ||
      !Number.isFinite(value) ||
      value < field.min ||
      value > field.max ||
      (field.step === 1 && !Number.isInteger(value))
    ) {
      errors[field.name] =
        `Enter ${field.step === 1 ? "a whole number" : "a number"} from ${field.min.toLocaleString("en-US")} to ${field.max.toLocaleString("en-US")}.`;
    }
  }

  if (
    row.currentModel &&
    !errors.inputTokens &&
    !errors.outputTokens
  ) {
    const current = models[row.currentModel];
    const { inputTokens, outputTokens } = parsed;
    const problem = tokenProblem(current, inputTokens, outputTokens);
    if (problem) {
      const exceedsOutput =
        current.maxOutput !== null && outputTokens > current.maxOutput;
      errors[exceedsOutput ? "outputTokens" : "inputTokens"] = problem;
    }
    if (row.comparisonModel && row.comparisonModel !== "auto") {
      const comparisonProblem = tokenProblem(
        models[row.comparisonModel],
        inputTokens,
        outputTokens,
      );
      if (comparisonProblem) errors.comparisonModel = comparisonProblem;
    }
  }

  return {
    errors,
    workload: {
      ...parsed,
      currentModel: row.currentModel || "gpt-5.4",
      comparisonModel: row.comparisonModel || undefined,
      task: row.task || "chat",
      quality: row.quality || "balanced",
      committed: row.committed,
    },
  };
}

function WorkloadFields({
  row,
  number,
  errors,
  update,
  remove,
  showInferredMarkers,
}: {
  row: Draft;
  number: number;
  errors?: RowErrors;
  update: (patch: Partial<Draft>) => void;
  remove?: () => void;
  showInferredMarkers: boolean;
}) {
  const provider = row.currentModel ? models[row.currentModel].provider : "";
  const comparisonError = errors?.comparisonModel;
  const currentModelError = errors?.currentModel;
  const taskError = errors?.task;
  const qualityError = errors?.quality;

  function inferredMarker(field: InferredField) {
    return showInferredMarkers && row.inferredFields.includes(field) ? (
      <span className="ml-2 inline-block rounded border border-border px-1.5 py-0.5 text-xs font-normal text-muted-foreground">
        AI inferred
      </span>
    ) : null;
  }

  function usageInput(field: (typeof numericFields)[number]) {
    const id = `workload-${row.id}-${field.name}`;
    const error = errors?.[field.name];
    const hint = "hint" in field ? field.hint : undefined;
    const description = [hint && `${id}-hint`, error && `${id}-error`]
      .filter(Boolean)
      .join(" ");
    return (
      <div key={field.name} className="min-w-0 text-sm">
        <label htmlFor={id} className="block font-medium sm:min-h-12">
          {field.label}
          {inferredMarker(field.name)}
        </label>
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
        {hint && (
          <p id={`${id}-hint`} className="mt-1.5 text-xs text-muted-foreground">
            {hint}
          </p>
        )}
        {error && (
          <p id={`${id}-error`} className="field-error mt-1 text-rose-800">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <fieldset className="min-w-0 rounded-lg border border-border px-3 pb-4 pt-2 sm:px-5">
      <legend className="px-2 text-base font-semibold">
        Workload {number}
      </legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="min-w-0 text-sm font-medium text-slate-800">
          Provider
          <select
            name="provider"
            value={provider}
            aria-label={`Provider for workload ${number}`}
            className={controlClass}
            onChange={(event) => {
              const next = modelIds.find(
                (id) => models[id].provider === event.target.value,
              );
              if (next) update({ currentModel: next });
            }}
          >
            {!provider && <option value="">Choose a provider</option>}
            {Object.entries(providers).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 text-sm font-medium text-slate-800">
          Current model
          {inferredMarker("currentModel")}
          <select
            name="currentModel"
            value={row.currentModel}
            disabled={!provider}
            aria-invalid={Boolean(currentModelError)}
            aria-describedby={
              currentModelError ? `workload-${row.id}-model-error` : undefined
            }
            className={controlClass}
            onChange={(event) =>
              update({ currentModel: event.target.value as ModelId })
            }
          >
            {!provider && <option value="">Choose a model</option>}
            {modelIds
              .filter((id) => models[id].provider === provider)
              .map((id) => (
                <option key={id} value={id}>
                  {models[id].label}
                </option>
              ))}
          </select>
          {currentModelError && (
            <span
              id={`workload-${row.id}-model-error`}
              className="field-error mt-1 block text-rose-800"
            >
              {currentModelError}
            </span>
          )}
        </label>
        <label className="min-w-0 text-sm font-medium text-slate-800">
          Task type
          {inferredMarker("task")}
          <select
            name="task"
            value={row.task}
            aria-invalid={Boolean(taskError)}
            aria-describedby={
              taskError ? `workload-${row.id}-task-error` : undefined
            }
            className={controlClass}
            onChange={(event) => update({ task: event.target.value as Task })}
          >
            {!row.task && <option value="">Choose a task type</option>}
            {Object.entries(taskLabels).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          {taskError && (
            <span
              id={`workload-${row.id}-task-error`}
              className="field-error mt-1 block text-rose-800"
            >
              {taskError}
            </span>
          )}
        </label>
        <label className="min-w-0 text-sm font-medium text-slate-800">
          Quality requirement
          {inferredMarker("quality")}
          <select
            name="quality"
            value={row.quality}
            aria-invalid={Boolean(qualityError)}
            aria-describedby={
              qualityError ? `workload-${row.id}-quality-error` : undefined
            }
            className={controlClass}
            onChange={(event) =>
              update({ quality: event.target.value as Quality })
            }
          >
            {!row.quality && (
              <option value="">Choose a quality requirement</option>
            )}
            {Object.entries(qualityLabels).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          {qualityError && (
            <span
              id={`workload-${row.id}-quality-error`}
              className="field-error mt-1 block text-rose-800"
            >
              {qualityError}
            </span>
          )}
        </label>
        <label className="min-w-0 text-sm font-medium text-slate-800 sm:col-span-2">
          Compare with
          {inferredMarker("comparisonModel")}
          <select
            name="comparisonModel"
            id={`workload-${row.id}-comparisonModel`}
            value={row.comparisonModel}
            aria-invalid={Boolean(comparisonError)}
            aria-describedby={
              comparisonError
                ? `workload-${row.id}-comparison-error`
                : undefined
            }
            className={controlClass}
            onChange={(event) =>
              update({
                comparisonModel: event.target.value as Draft["comparisonModel"],
              })
            }
          >
            <option value="auto">Find an evidence-backed option</option>
            <option value="">Keep current model</option>
            {(Object.entries(providers) as [Provider, string][]).map(
              ([id, label]) => (
                <optgroup key={id} label={label}>
                  {modelIds
                    .filter((model) => models[model].provider === id)
                    .map((model) => (
                      <option key={model} value={model}>
                        {models[model].label}
                      </option>
                    ))}
                </optgroup>
              ),
            )}
          </select>
          {comparisonError && (
            <span
              id={`workload-${row.id}-comparison-error`}
              className="field-error mt-1 block text-rose-800"
            >
              {comparisonError}
            </span>
          )}
        </label>
      </div>
      <div className="mt-6 border-t border-border pt-4">
        <p className="mb-3 text-sm font-semibold">Request volume</p>
        <div className="grid gap-4 sm:grid-cols-3">
          {numericFields.slice(0, 3).map(usageInput)}
        </div>
      </div>
      <details className="estimate-options mt-5 text-sm">
        <summary>
          <span className="flex items-center gap-2">
            <SlidersHorizontal size={16} aria-hidden="true" /> Pricing
            assumptions
          </span>
          <ChevronDown size={17} aria-hidden="true" />
        </summary>
        <div className="grid gap-4 pb-4 sm:grid-cols-2">
          {numericFields.slice(3).map(usageInput)}
          <label className="inline-flex min-h-11 items-center gap-2.5 sm:col-span-2">
            <input
              type="checkbox"
              name="committed"
              checked={row.committed}
              onChange={(event) => update({ committed: event.target.checked })}
              className="size-4 shrink-0 accent-primary"
            />
            Include the assumed 20% committed-capacity discount
            {inferredMarker("committed")}
          </label>
        </div>
      </details>
      {remove && (
        <Button
          type="button"
          variant="ghost"
          onClick={remove}
          className="mt-2 min-h-11"
          aria-label={`Remove workload ${number}`}
        >
          Remove
        </Button>
      )}
    </fieldset>
  );
}

export default function WorkloadAnalyzer() {
  use(browser("Workload drafts are stored in this browser."));
  const [rows, setRows] = useState(loadDrafts);
  const nextId = useRef(Math.max(...rows.map((row) => row.id)) + 1);
  const [errors, setErrors] = useState<Record<number, RowErrors>>({});
  const [report, setReport] = useState<ReturnType<
    typeof estimateReport
  > | null>(null);
  const [reportWorkloads, setReportWorkloads] = useState<Workload[]>([]);
  const [storageError, setStorageError] = useState(false);
  const [removed, setRemoved] = useState<{ row: Draft; index: number } | null>(
    null,
  );
  const [status, setStatus] = useState("");
  const [intakeText, setIntakeText] = useState("");
  const [intakeState, setIntakeState] = useState<
    "idle" | "loading" | "success" | "error"
  >("idle");
  const [intakeError, setIntakeError] = useState("");
  const [intakeMockMode, setIntakeMockMode] = useState(false);
  const [reviewRequired, setReviewRequired] = useState(false);
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const calculateButton = useRef<HTMLButtonElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);

  function intakeToDrafts(output: IntakeOutput): Draft[] {
    return output.workloads.map((line, index) => ({
      id: nextId.current + index,
      currentModel: line.currentModel ?? "",
      comparisonModel: line.comparisonModel ?? "",
      task: line.task ?? "",
      quality: line.quality ?? "",
      committed: line.committed ?? false,
      requests: line.requests === null ? "" : String(line.requests),
      inputTokens: line.inputTokens === null ? "" : String(line.inputTokens),
      outputTokens:
        line.outputTokens === null ? "" : String(line.outputTokens),
      prefixPercent:
        line.prefixPercent === null ? "" : String(line.prefixPercent),
      cacheHitPercent:
        line.cacheHitPercent === null ? "" : String(line.cacheHitPercent),
      batchPercent: line.batchPercent === null ? "" : String(line.batchPercent),
      routingPercent:
        line.routingPercent === null ? "" : String(line.routingPercent),
      inferredFields: line.inferredFields,
    }));
  }

  async function extractIntake(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIntakeState("loading");
    setIntakeError("");
    setIntakeMockMode(false);
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 12_000);
      let response: Response;
      try {
        response = await fetch("/api/intake", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ description: intakeText }),
          signal: controller.signal,
        });
      } finally {
        window.clearTimeout(timeout);
      }
      const payload = (await response.json()) as {
        data?: IntakeOutput;
        error?: { message?: string };
        meta?: { developmentMock?: boolean };
      };
      if (!response.ok || !payload.data) {
        throw new Error(
          payload.error?.message ??
            "AI intake did not return workload data. Use the manual editor below.",
        );
      }

      const nextRows = intakeToDrafts(payload.data);
      if (nextRows.length === 0) {
        throw new Error("No workload was identified. Use the manual editor below.");
      }
      nextId.current += nextRows.length;
      updateRows(nextRows);
      setReviewRequired(true);
      setReviewConfirmed(false);
      setIntakeMockMode(payload.meta?.developmentMock === true);
      setIntakeState("success");
      setStatus("Workloads extracted. Review every value before calculating.");
      requestAnimationFrame(() => reviewHeading.current?.focus());
    } catch (error) {
      setIntakeState("error");
      setIntakeError(
        error instanceof Error
          ? error.message
          : "AI intake failed. Use the manual editor below.",
      );
    }
  }

  function updateRows(next: Draft[]) {
    setRows(next);
    setReport(null);
    setReportWorkloads([]);
    setErrors({});
    setStatus("");
    if (reviewRequired) setReviewConfirmed(false);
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
    requestAnimationFrame(() =>
      document.getElementById(`workload-${row.id}-requests`)?.focus(),
    );
  }

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reviewRequired && !reviewConfirmed) {
      setStatus("Review the extracted values and confirm them before calculating.");
      requestAnimationFrame(() => reviewHeading.current?.focus());
      return;
    }
    const form = event.currentTarget;
    const checked = rows.map(validateDraft);
    const issues = Object.fromEntries(
      rows.flatMap((row, index) =>
        Object.keys(checked[index].errors).length
          ? [[row.id, checked[index].errors]]
          : [],
      ),
    );
    setErrors(issues);
    if (Object.keys(issues).length) {
      setReport(null);
      setStatus(
        "Correct the highlighted workload fields, then calculate again.",
      );
      requestAnimationFrame(() => {
        const firstInvalid = form.querySelector<HTMLElement>(
          '[aria-invalid="true"]',
        );
        const options = firstInvalid?.closest("details");
        if (options) options.open = true;
        firstInvalid?.focus();
      });
      return;
    }

    const workloads = checked.map(({ workload }) => workload);
    setReport(workloads.length ? estimateReport(workloads) : null);
    setReportWorkloads(workloads);
    setStatus("Savings report ready.");
    requestAnimationFrame(() =>
      document.getElementById("report-title")?.focus(),
    );
  }

  return (
    <div className="min-w-0">
      <section
        aria-labelledby="intake-title"
        className="workbench-panel mb-5 space-y-4"
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
            Optional AI intake
          </p>
          <h3 id="intake-title" className="mt-1 text-xl font-semibold tracking-tight">
            Describe your workloads in plain English.
          </h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Meterline extracts a draft only. Review and correct every field before any cost is calculated.
          </p>
        </div>
        <form onSubmit={extractIntake} className="space-y-3">
          <label htmlFor="intake-description" className="block text-sm font-medium">
            Workload description
          </label>
          <textarea
            id="intake-description"
            name="description"
            value={intakeText}
            onChange={(event) => setIntakeText(event.target.value)}
            maxLength={4_000}
            rows={4}
            required
            spellCheck
            autoComplete="off"
            placeholder="e.g. A support bot handles 40,000 chats monthly on GPT-5.4 with a long shared system prompt…"
            aria-describedby="intake-description-hint intake-status"
            className={`${controlClass} min-h-32 resize-y py-3`}
          />
          <p id="intake-description-hint" className="text-xs text-muted-foreground">
            Up to 4,000 characters. Do not include API keys, invoices, or customer data.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" className={buttonClass} disabled={intakeState === "loading"}>
              {intakeState === "loading" ? "Extracting…" : "Extract workloads"}
              {intakeState !== "loading" && <ArrowRight aria-hidden="true" />}
            </Button>
            <span id="intake-status" role="status" aria-live="polite" className="text-sm text-muted-foreground">
              {intakeState === "loading" ? "Reading the description…" : ""}
            </span>
          </div>
          {intakeError && (
            <p role="alert" className="text-sm text-rose-800">
              {intakeError} The manual editor remains available below.
            </p>
          )}
          {intakeMockMode && (
            <p role="note" className="text-sm text-amber-900">
              Development mock mode is active. These sample values are for local review-flow testing only; no provider call was made.
            </p>
          )}
        </form>
      </section>
      {reviewRequired && !reviewConfirmed && (
        <section
          aria-labelledby="review-title"
          className="mb-5 rounded-lg border border-primary/30 bg-accent/60 p-4"
        >
          <h3
            id="review-title"
            ref={reviewHeading}
            tabIndex={-1}
            className="text-base font-semibold outline-none"
          >
            Review extracted workloads
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Fields inferred from your description are marked below. Correct missing or uncertain values, then confirm before calculating.
          </p>
          {!reviewConfirmed && (
            <Button
              type="button"
              className={`${buttonClass} mt-3`}
              onClick={() => {
                setReviewRequired(false);
                setReviewConfirmed(true);
                setStatus("Values reviewed. You can calculate savings now.");
                requestAnimationFrame(() => calculateButton.current?.focus());
              }}
            >
              Confirm reviewed values
            </Button>
          )}
        </section>
      )}
      <form
        noValidate
        onSubmit={calculate}
        className="workbench-panel space-y-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-4">
          <h3 className="text-xl font-semibold tracking-tight">
            Workload editor
          </h3>
          <span className="text-xs text-muted-foreground">
            {rows.length} {rows.length === 1 ? "workload" : "workloads"}
          </span>
        </div>
        <MotionConfig reducedMotion="user">
          <AnimatePresence initial={false}>
            {rows.map((row, index) => (
              <motion.div
                key={row.id}
                layout="position"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              >
                <WorkloadFields
                  row={row}
                  number={index + 1}
                  errors={errors[row.id]}
                  showInferredMarkers={reviewConfirmed}
                  update={(patch) => {
                    updateRows(
                      rows.map((entry) =>
                        entry.id === row.id ? { ...entry, ...patch } : entry,
                      ),
                    );
                  }}
                  remove={
                    rows.length < 2
                      ? undefined
                      : () => {
                          updateRows(
                            rows.filter((entry) => entry.id !== row.id),
                          );
                          setRemoved({ row, index });
                          addButton.current?.focus();
                        }
                  }
                />
                {reviewRequired && !reviewConfirmed && row.inferredFields.length > 0 && (
                  <p className="mt-2 px-1 text-xs text-muted-foreground">
                    Inferred from your description: {row.inferredFields
                      .map((field: InferredField) => intakeFieldLabels[field])
                      .join(", ")}. Review these values before confirming.
                  </p>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </MotionConfig>
        <div className="flex flex-wrap gap-2.5">
          <Button
            ref={addButton}
            type="button"
            variant="outline"
            onClick={addRow}
            className={buttonClass}
            disabled={rows.length >= maxRows}
          >
            <Plus aria-hidden="true" /> Add workload
          </Button>
          <Button
            ref={calculateButton}
            type="submit"
            className={buttonClass}
            disabled={reviewRequired && !reviewConfirmed}
          >
            {reviewRequired && !reviewConfirmed
              ? "Confirm values to calculate"
              : "Calculate savings"} <ArrowRight aria-hidden="true" />
          </Button>
          {removed && rows.length < maxRows && (
            <Button
              type="button"
              variant="ghost"
              className={buttonClass}
              onClick={() => {
                const next = [...rows];
                next.splice(removed.index, 0, removed.row);
                updateRows(next);
                setRemoved(null);
                requestAnimationFrame(() =>
                  document
                    .getElementById(`workload-${removed.row.id}-requests`)
                    ?.focus(),
                );
              }}
            >
              <Undo2 aria-hidden="true" /> Undo removal
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          USD text-token rates checked {catalogChecked}.
        </p>
        {rows.length >= maxRows && (
          <p className="text-sm text-slate-600">
            This draft has reached the {maxRows}-workload limit.
          </p>
        )}
        {storageError && (
          <p role="status" className="text-sm text-amber-900">
            Browser storage is unavailable. This draft may be lost on reload.
          </p>
        )}
        <p
          role="status"
          className={
            Object.keys(errors).length ? "text-sm text-rose-800" : "sr-only"
          }
        >
          {status}
        </p>
      </form>
      {report && <SavingsReport report={report} workloads={reportWorkloads} />}
    </div>
  );
}
