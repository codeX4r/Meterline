"use client";

import { use, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useSearchParams } from "next/navigation";
import { browser } from "react-dom";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { Combobox } from "@base-ui/react/combobox";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Download,
  FileText,
  Info,
  LoaderCircle,
  Plus,
  Upload,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProviderMark } from "@/components/ui/provider-mark";
import { workloadInputSchema } from "@/lib/report-schema";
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
  type Quality,
  type Task,
} from "@/lib/model-registry";
import {
  intakeFieldLabels,
  type IntakeOutput,
  type InferredField,
} from "@/lib/intake-schema";
import { duplicateDraft, loadDrafts, maxRows, newDraft, saveDrafts, type Draft } from "@/lib/workload-draft";
import { parseUsageCsv, usageCsvSample, type ImportField, type UsageCsvResult } from "@/lib/usage-csv";
import { pricedCatalog, type ActivePricing } from "@/lib/pricing";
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
  Record<NumericField | "currentModel" | "task" | "quality" | "comparisonModelId", string>
>;

const controlClass = "control";
const buttonClass = "min-h-11 px-4 py-2 font-semibold";
const optionPanels = ["advanced", "pricing"] as const;
type OptionPanel = (typeof optionPanels)[number];
type IntakeTab = "ai" | "csv";
type CsvImportMode = "replace" | "append";

type ModelOptionGroup = {
  value: string;
  items: { id: ModelId; label: string }[];
};

const comparisonModelGroups: ModelOptionGroup[] = Object.entries(providers).map(
  ([provider, label]) => ({
    value: label,
    items: modelIds
      .filter((id) => models[id].provider === provider)
      .map((id) => ({ id, label: models[id].label })),
  }),
);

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
    if (row.comparisonMode === "specific-model" && row.comparisonModelId) {
      const comparisonProblem = tokenProblem(
        models[row.comparisonModelId],
        inputTokens,
        outputTokens,
      );
      if (comparisonProblem) errors.comparisonModelId = comparisonProblem;
    }
  }
  if (row.comparisonMode === "specific-model") {
    if (!row.comparisonModelId) errors.comparisonModelId = "Choose a comparison model.";
    else if (row.comparisonModelId === row.currentModel) {
      errors.comparisonModelId = "Choose a different model from the current model.";
    }
  }

  return {
    errors,
    workload: {
      ...parsed,
      currentModel: row.currentModel || "gpt-5.4",
      comparisonMode: row.comparisonMode,
      comparisonModelId: row.comparisonModelId,
      task: row.task || "chat",
      quality: row.quality || "balanced",
      committed: row.committed,
    },
  };
}

function ModelComparisonSelect({
  row,
  error,
  update,
}: {
  row: Draft;
  error?: string;
  update: (patch: Partial<Draft>) => void;
}) {
  const id = `workload-${row.id}-comparisonModelId`;
  const describedBy = error ? `${id}-error` : undefined;

  return (
    <div className="mt-3">
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">
        Comparison model
      </label>
      <Combobox.Root
        name="comparisonModelId"
        items={comparisonModelGroups}
        multiple={false}
        value={row.comparisonModelId ?? null}
        onValueChange={(value) => {
          if (value) update({ comparisonModelId: value as ModelId });
        }}
        itemToStringLabel={(value: ModelId) => models[value].label}
        itemToStringValue={(value: ModelId) => value}
        filter={(item: ModelId, query: string) => {
          const search = query.trim().toLowerCase();
          return !search || models[item].label.toLowerCase().includes(search) || models[item].provider.toLowerCase().includes(search);
        }}
      >
        <Combobox.InputGroup className="relative mt-1.5">
          <Combobox.Input
            id={id}
            placeholder="Search models…"
            autoComplete="off"
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy}
            className={`${controlClass} mt-0 pr-11`}
          />
          <Combobox.Trigger
            aria-label="Open model list"
            className="absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center rounded-r-lg text-muted-foreground transition-colors duration-200 hover:text-foreground focus-visible:text-foreground"
          >
            <ChevronDown size={16} aria-hidden="true" />
          </Combobox.Trigger>
        </Combobox.InputGroup>
        <Combobox.Portal>
          <Combobox.Positioner className="z-30 mt-1 w-[var(--anchor-width)]" sideOffset={4}>
            <Combobox.Popup className="max-h-72 overflow-auto rounded-lg border border-border bg-popover p-1.5 text-sm shadow-lg">
              <Combobox.Empty className="px-2.5 py-3 text-muted-foreground">
                No matching models.
              </Combobox.Empty>
              <Combobox.List>
                {(group: ModelOptionGroup) => (
                  <Combobox.Group key={group.value} items={group.items}>
                    <Combobox.GroupLabel className="px-2.5 pb-1 pt-2 text-xs font-semibold text-muted-foreground">
                      {group.value}
                    </Combobox.GroupLabel>
                    <Combobox.Collection>
                      {(item: { id: ModelId; label: string }) => (
                        <Combobox.Item
                          key={item.id}
                          value={item.id}
                          className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-foreground outline-none transition-colors duration-150 data-highlighted:bg-accent data-selected:bg-accent/70 motion-reduce:transition-none"
                        >
                          <ProviderMark provider={models[item.id].provider} size={17} className="shrink-0 text-primary" />
                          <Combobox.ItemIndicator className="flex size-4 shrink-0 items-center justify-center text-primary">
                            <Check size={14} aria-hidden="true" />
                          </Combobox.ItemIndicator>
                          <span className="min-w-0 truncate">{item.label}</span>
                        </Combobox.Item>
                      )}
                    </Combobox.Collection>
                  </Combobox.Group>
                )}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
      {error && (
        <p id={`${id}-error`} className="field-error mt-1 text-sm text-rose-800">
          {error}
        </p>
      )}
    </div>
  );
}

function WorkloadFields({
  row,
  number,
  errors,
  update,
  duplicate,
  remove,
  showInferredMarkers,
  importedFields,
}: {
  row: Draft;
  number: number;
  errors?: RowErrors;
  update: (patch: Partial<Draft>) => void;
  duplicate?: () => void;
  remove?: () => void;
  showInferredMarkers: boolean;
  importedFields?: Set<ImportField>;
}) {
  const [activePanel, setActivePanel] = useState<OptionPanel>("advanced");
  const optionTabRefs = useRef<Record<OptionPanel, HTMLButtonElement | null>>({
    advanced: null,
    pricing: null,
  });
  const provider =
    row.currentModel && models[row.currentModel]
      ? models[row.currentModel].provider
      : "";
  const comparisonError = errors?.comparisonModelId;
  const currentModelError = errors?.currentModel;
  const taskError = errors?.task;
  const qualityError = errors?.quality;

  const hasPricingError = [
    "prefixPercent",
    "cacheHitPercent",
    "batchPercent",
    "routingPercent",
  ].some((field) => Boolean(errors?.[field as NumericField]));

  useEffect(() => {
    const nextPanel: OptionPanel | undefined = comparisonError
      ? "advanced"
      : hasPricingError
        ? "pricing"
        : undefined;

    if (!nextPanel || nextPanel === activePanel) return;

    const frame = requestAnimationFrame(() => {
      setActivePanel(nextPanel);
    });

    return () => cancelAnimationFrame(frame);
  }, [activePanel, comparisonError, hasPricingError]);
  function selectPanel(panel: OptionPanel, focus = false) {
    setActivePanel(panel);
    if (focus) requestAnimationFrame(() => optionTabRefs.current[panel]?.focus());
  }

  function handlePanelKeyDown(event: KeyboardEvent<HTMLButtonElement>, panel: OptionPanel) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const index = optionPanels.indexOf(panel);
    const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? optionPanels.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + optionPanels.length) % optionPanels.length;
    selectPanel(optionPanels[nextIndex], true);
  }

  function inferredMarker(field: InferredField) {
    return showInferredMarkers && row.inferredFields.includes(field) ? (
      <span className="ml-2 inline-block rounded border border-border px-1.5 py-0.5 text-xs font-normal text-muted-foreground">
        AI inferred
      </span>
    ) : null;
  }

  function importedMarker(field: ImportField) {
    return importedFields?.has(field) ? (
      <span className="ml-2 inline-block rounded border border-primary/20 px-1.5 py-0.5 text-xs font-normal text-primary">
        Imported
      </span>
    ) : null;
  }

  function usageInput(field: (typeof numericFields)[number]) {
    const id = `workload-${row.id}-${field.name}`;
    const error = errors?.[field.name];
    const hint = "hint" in field ? field.hint : undefined;
    const isPercentage = field.name.endsWith("Percent");
    const description = [hint && `${id}-hint`, error && `${id}-error`]
      .filter(Boolean)
      .join(" ");
    return (
      <div key={field.name} className="min-w-0 text-sm">
        <label htmlFor={id} className="block font-medium leading-snug">
          {field.label}
          {field.name === "requests" && importedMarker("requests")}
          {field.name === "inputTokens" && importedMarker("inputTokens")}
          {field.name === "outputTokens" && importedMarker("outputTokens")}
          {inferredMarker(field.name)}
        </label>
        <div className={isPercentage ? "mt-1.5 inline-flex items-center gap-2" : "mt-1.5 w-full max-w-[13rem]"}>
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
            className={`${controlClass} mt-0 ${isPercentage ? "w-24" : "w-full"}`}
          />
          {isPercentage && <span className="text-sm font-medium text-muted-foreground">%</span>}
        </div>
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
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
          {importedMarker("currentModel")}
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
      </div>
      <div className="mt-6 border-t border-border pt-4">
        <p className="mb-3 text-sm font-semibold">Request volume</p>
        <div className="grid gap-4 sm:grid-cols-3">
          {numericFields.slice(0, 3).map(usageInput)}
        </div>
      </div>
      <div className="mt-5 border-t border-border pt-3">
        <div role="tablist" aria-label={`Workload ${number} options`} className="flex gap-1 rounded-lg bg-muted/60 p-1">
          {([
            ["advanced", "Advanced"],
            ["pricing", "Pricing options"],
          ] as const).map(([panel, label]) => (
            <button
              key={panel}
              ref={(element) => { optionTabRefs.current[panel] = element; }}
              type="button"
              role="tab"
              id={`workload-${row.id}-${panel}-tab`}
              aria-selected={activePanel === panel}
              aria-controls={`workload-${row.id}-${panel}-panel`}
              tabIndex={activePanel === panel ? 0 : -1}
              onClick={() => selectPanel(panel)}
              onKeyDown={(event) => handlePanelKeyDown(event, panel)}
              className={`min-h-10 flex-1 rounded-md px-3 text-sm font-semibold transition-colors duration-200 motion-reduce:transition-none ${activePanel === panel ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <AnimatePresence initial={false} mode="wait">
          {activePanel === "advanced" ? (
            <motion.div
              key="advanced"
              id={`workload-${row.id}-advanced-panel`}
              role="tabpanel"
              aria-labelledby={`workload-${row.id}-advanced-tab`}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <fieldset className="grid grid-cols-1 gap-2 pb-2 pt-4 md:grid-cols-3">
                <legend className="sr-only">Comparison preference</legend>
                {([
                  ["auto", "Automatically find the best evidence-backed alternative", "We'll pick the cheapest models that meet your quality needs and show trade-offs."],
                  ["keep-current", "Keep current model", "Analyse savings using levers like caching, batch pricing, routing, and committed capacity without changing the current model."],
                  ["specific-model", "Compare against a specific model", "Choose a model manually to compare cost, quality, and trade-offs."],
                ] as const).map(([mode, title, description]) => (
                  <div
                    key={mode}
                    className={`min-w-0 cursor-pointer rounded-lg border p-3 transition-[background-color,border-color,box-shadow] duration-200 motion-reduce:transition-none ${row.comparisonMode === mode ? "border-primary/50 bg-accent/55 shadow-sm" : "border-border bg-card/60 hover:border-primary/30"}`}
                  >
                    <label className="block cursor-pointer">
                      <span className="flex items-start gap-3">
                        <input
                          type="radio"
                          name={`comparisonMode-${row.id}`}
                          value={mode}
                          checked={row.comparisonMode === mode}
                          onChange={() => update({ comparisonMode: mode })}
                          className="mt-1 size-4 shrink-0 accent-primary"
                        />
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-2 text-sm font-semibold leading-snug text-slate-900">
                            {title}
                            {mode === "auto" && <span className="rounded border border-primary/20 px-1.5 py-0.5 text-xs font-medium text-primary">Default</span>}
                          </span>
                          <span className="mt-1.5 block text-xs leading-relaxed text-muted-foreground">{description}</span>
                        </span>
                      </span>
                    </label>
                    {mode === "specific-model" && row.comparisonMode === "specific-model" && (
                      <AnimatePresence initial={false}>
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.2 }}
                          className="overflow-hidden"
                        >
                          <ModelComparisonSelect row={row} error={comparisonError} update={update} />
                        </motion.div>
                      </AnimatePresence>
                    )}
                  </div>
                ))}
              </fieldset>
            </motion.div>
          ) : (
            <motion.div
              key="pricing"
              id={`workload-${row.id}-pricing-panel`}
              role="tabpanel"
              aria-labelledby={`workload-${row.id}-pricing-tab`}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="grid gap-x-6 gap-y-4 pb-2 pt-4 sm:grid-cols-2">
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
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {duplicate && <Button type="button" variant="ghost" onClick={duplicate} className="min-h-11" aria-label={`Duplicate workload ${number}`}>Duplicate</Button>}
        {remove && <Button type="button" variant="ghost" onClick={remove} className="min-h-11" aria-label={`Remove workload ${number}`}>Remove</Button>}
      </div>
    </fieldset>
  );
}

export default function WorkloadAnalyzer() {
  use(browser("Workload drafts are stored in this browser."));
  const [rows, setRows] = useState(loadDrafts);
  const searchParams = useSearchParams();
  const prefillApplied = useRef(false);
  const nextId = useRef(Math.max(...rows.map((row) => row.id)) + 1);
  const [errors, setErrors] = useState<Record<number, RowErrors>>({});
  const [report, setReport] = useState<ReturnType<
    typeof estimateReport
  > | null>(null);
  const [reportWorkloads, setReportWorkloads] = useState<Workload[]>([]);
  const [pricingDate, setPricingDate] = useState<string>(catalogChecked);
  const [alertsAvailable, setAlertsAvailable] = useState(false);
  const [alertsPreview, setAlertsPreview] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const calculation = useRef<AbortController | null>(null);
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
  const [reviewKind, setReviewKind] = useState<"ai" | "csv">("ai");
  const [intakeTab, setIntakeTab] = useState<IntakeTab>("ai");
  const [csvState, setCsvState] = useState<"idle" | "dragging" | "parsing" | "preview" | "error" | "imported">("idle");
  const [csvResult, setCsvResult] = useState<UsageCsvResult | null>(null);
  const [csvError, setCsvError] = useState("");
  const [importedFields, setImportedFields] = useState<Record<number, Set<ImportField>>>({});
  const csvInput = useRef<HTMLInputElement>(null);
  const intakeTabRefs = useRef<Record<IntakeTab, HTMLButtonElement | null>>({ ai: null, csv: null });
  const addButton = useRef<HTMLButtonElement>(null);
  const calculateButton = useRef<HTMLButtonElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (prefillApplied.current || searchParams.get("source") !== "embed") return;
    const parsed = workloadInputSchema.safeParse({
      currentModel: searchParams.get("model"),
      requests: Number(searchParams.get("requests")),
      inputTokens: Number(searchParams.get("inputTokens")),
      outputTokens: Number(searchParams.get("outputTokens")),
      task: searchParams.get("task") ?? "chat", quality: "balanced", prefixPercent: 0, cacheHitPercent: 0,
      batchPercent: 0, routingPercent: 0, committed: false, comparisonMode: "auto",
    });
    if (!parsed.success) return;
    const current = rows[0] ?? newDraft(1);
    const next = [{ ...current, currentModel: parsed.data.currentModel, requests: String(parsed.data.requests), inputTokens: String(parsed.data.inputTokens), outputTokens: String(parsed.data.outputTokens) }, ...rows.slice(1)];
    prefillApplied.current = true;
    const frame = requestAnimationFrame(() => {
      setRows(next);
      try { saveDrafts(next); } catch { setStorageError(true); }
      setStatus("Widget values loaded. Complete the task and quality fields before calculating.");
    });
    return () => cancelAnimationFrame(frame);
  }, [rows, searchParams]);

  function intakeToDrafts(output: IntakeOutput): Draft[] {
    return output.workloads.map((line, index) => ({
      id: nextId.current + index,
      currentModel: line.currentModel ?? "",
      comparisonMode: line.comparisonModel === "keep-current" ? "keep-current"
        : line.comparisonModel && line.comparisonModel !== "auto" ? "specific-model" : "auto",
      comparisonModelId: line.comparisonModel && line.comparisonModel !== "auto" && line.comparisonModel !== "keep-current"
        ? line.comparisonModel : undefined,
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
      setReviewKind("ai");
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

  async function parseCsvFile(file: File) {
    setCsvError("");
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setCsvState("error");
      setCsvError("Choose a .csv file.");
      return;
    }
    setCsvState("parsing");
    try {
      const text = await file.text();
      const result = parseUsageCsv(text, file.name);
      setCsvResult(result);
      setCsvState("preview");
    } catch (error) {
      setCsvState("error");
      setCsvError(error instanceof Error ? error.message : "That CSV could not be parsed.");
    }
  }

  function selectIntakeTab(tab: IntakeTab, focus = false) {
    setIntakeTab(tab);
    if (focus) requestAnimationFrame(() => intakeTabRefs.current[tab]?.focus());
  }

  function handleIntakeTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, tab: IntakeTab) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const next = event.key === "Home" ? "ai" : event.key === "End" ? "csv" : tab === "ai" ? "csv" : "ai";
    selectIntakeTab(next, true);
  }

  function downloadSampleCsv() {
    const url = URL.createObjectURL(new Blob([usageCsvSample], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "meterline-usage-sample.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  function hasMeaningfulWorkloads() {
    return rows.some((row) => row.requests || row.inputTokens || row.outputTokens || row.currentModel !== "gpt-5.4" || row.task !== "chat" || row.quality !== "balanced");
  }

  function importCsvWorkloads(mode: CsvImportMode) {
    if (!csvResult) return;
    const imported = csvResult.workloads.map((workload) => {
      const draft = newDraft(nextId.current++);
      return {
        ...draft,
        currentModel: workload.modelId,
        task: "" as Draft["task"],
        quality: "" as Draft["quality"],
        requests: workload.requests === null ? "" : String(workload.requests),
        inputTokens: workload.inputTokens === null ? "" : String(workload.inputTokens),
        outputTokens: workload.outputTokens === null ? "" : String(workload.outputTokens),
      } satisfies Draft;
    });
    if (!imported.length) {
      setCsvState("error");
      setCsvError("No usable workloads were found in this CSV.");
      return;
    }
    if (mode === "append" && rows.length + imported.length > maxRows) {
      setCsvState("error");
      setCsvError(`Meterline supports up to ${maxRows} workloads at a time.`);
      return;
    }
    const nextRows = mode === "append" ? [...rows, ...imported] : imported;
    updateRows(nextRows);
    setImportedFields(Object.fromEntries(imported.map((row, index) => [row.id, new Set(csvResult.workloads[index].importedFields)])));
    setReviewRequired(true);
    setReviewKind("csv");
    setReviewConfirmed(false);
    setCsvState("imported");
    setStatus(`${imported.length} ${imported.length === 1 ? "workload" : "workloads"} imported. Review the highlighted fields before calculating.`);
    requestAnimationFrame(() => reviewHeading.current?.focus());
  }

  function updateRows(next: Draft[]) {
    calculation.current?.abort();
    calculation.current = null;
    setCalculating(false);
    setRows(next);
    setReport(null);
    setReportWorkloads([]);
    setErrors({});
    setStatus("");
    if (reviewRequired) setReviewConfirmed(false);
    try {
      saveDrafts(next);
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

  async function calculate(event: FormEvent<HTMLFormElement>) {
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
        firstInvalid?.focus();
      });
      return;
    }

    const workloads = checked.map(({ workload }) => workload);
    if (calculation.current) return;
    const controller = new AbortController();
    calculation.current = controller;
    setCalculating(true);
    let pricing: ActivePricing | null = null;
    let available = false;
    let preview = false;
    try {
      const response = await fetch("/api/reports", {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5_000)]),
      });
      if (response.ok) ({ pricing, alertsAvailable: available, alertsPreview: preview = false } = await response.json());
    } catch {
      // The packaged catalog keeps local calculations available if storage is down.
    }
    if (controller.signal.aborted) return;
    calculation.current = null;
    setCalculating(false);
    setPricingDate(pricing?.checkedAt.slice(0, 10) ?? catalogChecked);
    setAlertsAvailable(available);
    setAlertsPreview(preview);
    setReport(workloads.length ? estimateReport(workloads, pricedCatalog(pricing?.prices)) : null);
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
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Optional intake</p>
            <h3 id="intake-title" className="mt-1 text-xl font-semibold tracking-tight">Add your workloads</h3>
            <p className="mt-2 text-sm text-muted-foreground">Describe your workload or import usage data. Review the values before calculating savings.</p>
          </div>
          <div role="tablist" aria-label="Workload intake method" className="flex rounded-lg bg-muted/60 p-1">
            {([["ai", "✧ Describe with AI"], ["csv", "↑ Import CSV"]] as const).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                id={`intake-${tab}-tab`}
                aria-selected={intakeTab === tab}
                aria-controls={`intake-${tab}-panel`}
                tabIndex={intakeTab === tab ? 0 : -1}
                ref={(element) => { intakeTabRefs.current[tab] = element; }}
                onKeyDown={(event) => handleIntakeTabKeyDown(event, tab)}
                onClick={() => selectIntakeTab(tab)}
                className={`min-h-10 rounded-md px-3 text-sm font-semibold transition-colors duration-200 motion-reduce:transition-none ${intakeTab === tab ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <AnimatePresence initial={false} mode="wait">
          {intakeTab === "ai" ? (
            <motion.div key="ai-intake" id="intake-ai-panel" role="tabpanel" aria-labelledby="intake-ai-tab" initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 4 }} transition={{ duration: 0.18 }}>
              <form onSubmit={extractIntake} className="space-y-3">
                <label htmlFor="intake-description" className="block text-sm font-medium">Workload description</label>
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
                <p id="intake-description-hint" className="text-xs text-muted-foreground">Up to 4,000 characters. Do not include API keys, invoices, or customer data.</p>
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="submit" className={buttonClass} disabled={intakeState === "loading"}>
                    {intakeState === "loading" ? "Extracting…" : "Extract workloads"}
                    {intakeState !== "loading" && <ArrowRight aria-hidden="true" />}
                  </Button>
                  <span id="intake-status" role="status" aria-live="polite" className="text-sm text-muted-foreground">{intakeState === "loading" ? "Reading the description…" : ""}</span>
                </div>
                {intakeError && <p role="alert" className="text-sm text-rose-800">{intakeError} The manual editor remains available below.</p>}
                {intakeMockMode && <p role="note" className="text-sm text-amber-900">Development mock mode is active. These sample values are for local review-flow testing only; no provider call was made.</p>}
              </form>
            </motion.div>
          ) : (
            <motion.div key="csv-intake" id="intake-csv-panel" role="tabpanel" aria-labelledby="intake-csv-tab" initial={{ opacity: 0, x: 4 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -4 }} transition={{ duration: 0.18 }} className="space-y-3">
              <input ref={csvInput} id="usage-csv-file" type="file" accept=".csv,text/csv" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) void parseCsvFile(file); event.target.value = ""; }} />
              {(csvState === "idle" || csvState === "dragging" || csvState === "error") && (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => csvInput.current?.click()}
                  onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); csvInput.current?.click(); } }}
                  onDragOver={(event) => { event.preventDefault(); setCsvState("dragging"); }}
                  onDragLeave={() => setCsvState(csvError ? "error" : "idle")}
                  onDrop={(event) => { event.preventDefault(); const file = event.dataTransfer.files[0]; if (file) void parseCsvFile(file); }}
                  className={`rounded-lg border border-dashed p-5 outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-primary/40 motion-reduce:transition-none ${csvState === "dragging" ? "border-primary bg-accent/70" : "border-border bg-card/40 hover:border-primary/40"}`}
                >
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary"><Upload aria-hidden="true" className="size-5" /></span>
                    <div className="min-w-0 flex-1"><p className="font-semibold">Drop your usage CSV here or click to browse</p><p className="mt-1 text-sm text-muted-foreground">Processed locally in your browser · OpenAI, Anthropic, or Meterline CSV files only</p></div>
                    <span className="text-xs font-medium text-muted-foreground">Max 10 MB</span>
                  </div>
                </div>
              )}
              {csvState === "parsing" && <div role="status" aria-live="polite" className="flex items-center gap-3 rounded-lg border border-border bg-card/40 p-4 text-sm"><LoaderCircle aria-hidden="true" className="size-4 animate-spin text-primary motion-reduce:animate-none" /> Reading and validating the CSV…</div>}
              {csvError && <p role="alert" className="text-sm text-rose-800">{csvError} <button type="button" className="font-semibold underline underline-offset-2" onClick={() => csvInput.current?.click()}>Choose another file</button></p>}
              <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                <details className="group">
                  <summary className="cursor-pointer font-medium text-primary">How to export usage data?</summary>
                  <div className="mt-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2"><a className="underline underline-offset-2" href="https://platform.openai.com/usage" target="_blank" rel="noreferrer">OpenAI Usage dashboard ↗</a><a className="underline underline-offset-2" href="https://console.anthropic.com/settings/usage" target="_blank" rel="noreferrer">Anthropic Usage dashboard ↗</a><span className="sm:col-span-2">Export a CSV from the provider dashboard, then review the detected model and totals here.</span></div>
                </details>
                <button type="button" className="inline-flex items-center gap-1.5 font-medium text-primary underline-offset-2 hover:underline" onClick={downloadSampleCsv}><Download aria-hidden="true" className="size-4" /> Download sample CSV</button>
              </div>
              {csvResult && (
                <div className="rounded-lg border border-border bg-card/50 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="flex items-center gap-2 font-semibold"><FileText aria-hidden="true" className="size-4 text-primary" /> {csvResult.fileName}</p><p className="mt-1 text-sm text-muted-foreground">{csvResult.workloads.length} workload{csvResult.workloads.length === 1 ? "" : "s"} detected · {csvResult.periodLabel} · {csvResult.providerLabel}</p></div><span role="status" aria-live="polite" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary"><Check aria-hidden="true" className="size-4" /> {csvState === "imported" ? "Imported" : "Successfully parsed"}</span></div>
                  <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[38rem] text-left text-sm"><thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="pb-2 pr-4 font-medium">Model</th><th className="pb-2 pr-4 font-medium">Requests/mo</th><th className="pb-2 pr-4 font-medium">Avg input</th><th className="pb-2 font-medium">Avg output</th></tr></thead><tbody>{csvResult.workloads.map((workload) => <tr key={`${workload.provider}-${workload.modelId}`} className="border-b border-border/70 last:border-0"><td className="py-2 pr-4 font-medium">{models[workload.modelId].label}</td><td className="py-2 pr-4">{workload.requests?.toLocaleString() ?? "Needs review"}{workload.estimatedMonthly && <span className="ml-1 text-xs text-muted-foreground">est.</span>}</td><td className="py-2 pr-4">{workload.inputTokens?.toLocaleString() ?? "Needs review"}</td><td className="py-2">{workload.outputTokens?.toLocaleString() ?? "Needs review"}</td></tr>)}</tbody></table></div>
                  {(csvResult.warnings.length > 0 || csvResult.workloads.some((workload) => workload.needsReview.length > 0)) && <p className="mt-3 flex items-start gap-2 text-sm text-muted-foreground"><Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" /> Some values require review before calculating.</p>}
                  {csvState !== "imported" ? <div className="mt-4 flex flex-wrap items-center gap-2">{hasMeaningfulWorkloads() ? <><Button type="button" className={buttonClass} onClick={() => importCsvWorkloads("replace")}>Replace existing workloads <ArrowRight aria-hidden="true" /></Button><Button type="button" variant="ghost" onClick={() => importCsvWorkloads("append")}>Add to existing</Button></> : <Button type="button" className={buttonClass} onClick={() => importCsvWorkloads("replace")}>Import {csvResult.workloads.length} workload{csvResult.workloads.length === 1 ? "" : "s"} <ArrowRight aria-hidden="true" /></Button>}<button type="button" className="px-2 text-sm font-medium text-muted-foreground hover:text-foreground" onClick={() => { setCsvResult(null); setCsvState("idle"); setCsvError(""); }}>Cancel</button></div> : <p className="mt-4 text-sm text-muted-foreground">Review the imported workloads below, then confirm them before calculating savings.</p>}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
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
            {reviewKind === "csv" ? "Review imported workloads" : "Review extracted workloads"}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {reviewKind === "csv" ? "Imported values are marked below. Confirm the task, quality, and optimization assumptions before calculating." : "Fields inferred from your description are marked below. Correct missing or uncertain values, then confirm before calculating."}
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
                  importedFields={importedFields[row.id]}
                  update={(patch) => {
                    updateRows(
                      rows.map((entry) =>
                        entry.id === row.id ? { ...entry, ...patch } : entry,
                      ),
                    );
                  }}
                  duplicate={rows.length >= maxRows ? undefined : () => {
                    const copy = duplicateDraft(row, nextId.current++);
                    if (importedFields[row.id]) {
                      setImportedFields((current) => ({ ...current, [copy.id]: new Set(current[row.id]) }));
                    }
                    const next = [...rows];
                    next.splice(index + 1, 0, copy);
                    updateRows(next);
                    requestAnimationFrame(() => document.getElementById(`workload-${copy.id}-requests`)?.focus());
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
            disabled={calculating || (reviewRequired && !reviewConfirmed)}
          >
            {calculating ? "Calculating…" : reviewRequired && !reviewConfirmed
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
          USD text-token rates checked {pricingDate}.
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
      {report && <SavingsReport report={report} workloads={reportWorkloads} pricingDate={pricingDate} alertsAvailable={alertsAvailable} alertsPreview={alertsPreview} />}
    </div>
  );
}
