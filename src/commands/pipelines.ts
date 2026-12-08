import { apiFetch, handleApiResponse } from "../lib/api.js";

type PipelineParameter = {
  name: string;
  type: "text" | "textarea" | "select";
  label: string;
  default: unknown;
  required: boolean;
  options?: { value: string; label: string }[];
};

type PipelineSummary = {
  id: string;
  slug: string;
  name: string;
  description: string;
  project_id?: string;
  created_at: string;
};

type PipelineDetail = PipelineSummary & {
  // The backend renamed the spec field `parameters` -> `inputs`
  // (88eggs-backend#246, 2026-07-25); `parameters` is read only as a fallback.
  inputs?: PipelineParameter[];
  parameters?: PipelineParameter[];
  steps?: PipelineStep[];
};

type PipelineStep = {
  key: string;
  type?: string;
  // A task step names its task (task_slug); a workflow step its workflow.
  task_slug?: string;
  workflow_slug?: string;
  inputs?: Record<string, unknown>;
};

type PinRow = { key: string; type: string; task: string; model: string | null; model_default: unknown };

type PipelineRunSummary = {
  id: string;
  pipeline_id: string;
  project_id: string;
  name: string | null;
  // "blocked": an upload cap stopped a step (88eggs-backend#384); "skipped": a guard found nothing to do.
  status: "running" | "to_be_reviewed" | "completed" | "failed" | "blocked" | "skipped";
  current_step_key: string | null;
  error: string | null;
  cost_usd: string | number | null;
  created_at: string;
  updated_at: string;
};

// step_state: one entry per started step. A task/evaluation step
// records its child task run; a review step records the decision.
type StepState = {
  status?: string;
  task_run_id?: string;
  outputs?: Record<string, unknown> | null;
  review?: { state?: string; fields?: Record<string, unknown> } | null;
  started_at?: string;
  finished_at?: string;
};

type PipelineRunDetail = PipelineRunSummary & {
  inputs: Record<string, unknown>;
  steps: { key: string; type: string; label?: string }[];
  step_state: Record<string, StepState>;
};

type PipelineRunListResponse = {
  pipeline_runs: PipelineRunSummary[];
  page: number;
  limit: number;
  total: number;
};

// A slug is only unique inside one project (#27), so two matches means: say which project (--project).
// Page through every pipeline (100 a page, the backend's cap) so one past the first page is still found (#44).
async function resolvePipelineBySlug(
  slug: string,
  project?: string,
  // GET /pipelines answers active ones only unless ?status=archived (88eggs-backend
  // src/app/pipelines/route.ts), so `restore` has to look in the archived list.
  status?: "archived",
): Promise<PipelineDetail | null> {
  const all: PipelineSummary[] = [];
  for (let page = 1; page <= 50; page++) {
    const q = new URLSearchParams({ limit: "100", page: String(page) });
    if (project) q.set("projectId", project);
    if (status) q.set("status", status);
    const list = await handleApiResponse<{ pipelines: PipelineSummary[]; total?: number }>(
      apiFetch(`/pipelines?${q}`),
    );
    if (!list) {
      return null;
    }
    all.push(...list.pipelines);
    if (list.pipelines.length === 0 || all.length >= (list.total ?? 0)) break;
  }
  // An id is unique, so it names exactly one pipeline; a slug may be shared (clones of clones keep it).
  const byId = all.filter((pipeline) => pipeline.id === slug);
  const matches = byId.length === 1 ? byId : all.filter((pipeline) => pipeline.slug === slug);
  if (matches.length > 1) {
    console.error(
      `Error: The slug "${slug}" matches ${matches.length} pipelines; nothing was changed. Use --project <projectId> or the pipeline id:\n` +
        matches.map((m) => `  ${m.id}  "${m.name}"  project ${m.project_id ?? "?"}`).join("\n"),
    );
    process.exitCode = 1;
    return null;
  }
  const match = matches[0];
  if (!match) {
    console.error(`Error: No ${status ? "archived " : ""}pipeline found with slug "${slug}"${project ? ` in project ${project}` : ""}.`);
    process.exitCode = 1;
    return null;
  }
  return handleApiResponse<PipelineDetail>(
    apiFetch(`/pipelines/${match.id}`),
  );
}

// The default output names the page and the total, so a cut can never go unnoticed (#44 had the same bug for `show`).
// --all walks every page (100 a page) and stops at `total`.
export async function listPipelines(
  options: { project?: string; page?: string; limit?: string; all?: boolean; json?: boolean } = {},
): Promise<void> {
  const build = (page: string | undefined, limit: string | undefined): string => {
    const params = new URLSearchParams();
    if (options.project) params.set("projectId", options.project);
    if (page) params.set("page", page);
    if (limit) params.set("limit", limit);
    return params.toString() ? `/pipelines?${params.toString()}` : "/pipelines";
  };
  type Body = { pipelines: PipelineSummary[]; page?: number; limit?: number; total?: number };
  let rows: PipelineSummary[] = [];
  let last: Body | null = null;
  if (options.all) {
    for (let page = 1; ; page++) {
      const body = await handleApiResponse<Body>(apiFetch(build(String(page), "100")));
      if (!body) return;
      last = body;
      rows = rows.concat(body.pipelines);
      if (body.pipelines.length === 0 || body.total === undefined || rows.length >= body.total) break;
    }
  } else {
    last = await handleApiResponse<Body>(apiFetch(build(options.page, options.limit)));
    if (!last) return;
    rows = last.pipelines;
  }
  if (options.json) {
    console.log(JSON.stringify(rows, null, 2));
    return;
  }
  if (rows.length === 0) {
    console.log("No pipelines found.");
    return;
  }
  for (const pipeline of rows) {
    console.log(`${pipeline.slug} -- ${pipeline.name} -- ${pipeline.description}`);
  }
  if (options.all) console.log(`-- all ${rows.length} of ${last?.total ?? rows.length}`);
  else if (last?.total !== undefined) console.log(`-- page ${last.page} (limit ${last.limit}, total ${last.total})${last.total > rows.length ? ` -- ${last.total - rows.length} more: use --all or --page` : ""}`);
}

// The input that holds a step's model pin: `model`, else the first `*_model` (song_model, tts_model, ...).
// One rule for both reading a pin (`show`) and writing one (`update-step`), so they always agree.
function modelInputName(inputs: Record<string, unknown>): string | undefined {
  return "model" in inputs ? "model" : Object.keys(inputs).find((k) => k.endsWith("_model"));
}

// A step's model pin: its `model` input, else the first `*_model` input (song_model, tts_model, ...).
// A template pin ({{pipeline.inputs.x}}) is shown as is, with that pipeline input's default alongside.
export function modelPins(pipeline: PipelineDetail): PinRow[] {
  const defaults = new Map(specOf(pipeline).map((p) => [p.name, p.default]));
  return (pipeline.steps ?? []).map((step) => {
    const inputs = step.inputs ?? {};
    const name = modelInputName(inputs);
    const value = name === undefined ? undefined : inputs[name];
    const model = typeof value === "string" ? value : value === undefined || value === null ? null : JSON.stringify(value);
    const ref = model === null ? null : /^\{\{\s*pipeline\.inputs\.([\w-]+)\s*\}\}$/.exec(model);
    return {
      key: step.key,
      type: step.type ?? "-",
      task: step.task_slug ?? step.workflow_slug ?? "-",
      model,
      model_default: ref ? (defaults.get(ref[1]) ?? null) : null,
    };
  });
}

// Change one step's model pin, returning the full steps array for PATCH /pipelines/:id
// (the backend takes steps as one JSON array) and what changed, for the report.
export function setStepModel(
  pipeline: PipelineDetail,
  key: string,
  model: string,
): { steps: PipelineStep[]; input: string; old: string | null } {
  const steps = pipeline.steps ?? [];
  const index = steps.findIndex((step) => step.key === key);
  if (index === -1) {
    throw new Error(`No step "${key}" in this pipeline. Steps: ${steps.map((s) => s.key).join(", ") || "(none)"}.`);
  }
  const inputs = steps[index]!.inputs ?? {};
  const input = modelInputName(inputs);
  if (input === undefined) {
    const names = Object.keys(inputs);
    throw new Error(
      `Step "${key}" has no model input (no "model" or "*_model"). Its inputs: ${names.length ? names.join(", ") : "(none)"}.`,
    );
  }
  const value = inputs[input];
  const old = typeof value === "string" ? value : value === undefined || value === null ? null : JSON.stringify(value);
  return {
    steps: steps.map((step, i) => (i === index ? { ...step, inputs: { ...(step.inputs ?? {}), [input]: model } } : step)),
    input,
    old,
  };
}

const MASKED = "***masked***";
const SECRET_NAME = /(^|_)(key|token|secret|password|passwd|auth|authorization|bearer|cookie|credential)s?($|_)|api_?key/i;
const SECRET_PREFIX = /^(sk_|sk-|rk_|pk_live_|whsec_|fk_|npm_|ghp_|gho_|github_pat_|xox|AIza|Bearer )/;
const TEMPLATE = /^\{\{[\s\S]*\}\}$/;

const SECRET_WORD = /^(keys?|tokens?|secrets?|passwd|password|auth|authorization|bearer|cookies?|credentials?)$/;

// Words of an input name: split on _, -, spaces and lower-to-Upper case changes (sessionToken -> session, token).
function nameIsSecret(name: string): boolean {
  if (SECRET_NAME.test(name)) return true;
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .split(/[_\-\s]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
  return words.some((word, i) => SECRET_WORD.test(word) || (word === "api" && words[i + 1] === "key"));
}

function looksSecret(value: string): boolean {
  const text = value.trimStart();
  return SECRET_PREFIX.test(text) || text.includes("-----BEGIN");
}

function maskValue(name: string | undefined, value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string" && TEMPLATE.test(value.trim())) return value;
  if (name !== undefined && nameIsSecret(name)) return MASKED;
  if (typeof value === "string") return looksSecret(value) ? MASKED : value;
  if (Array.isArray(value)) return value.map((item) => maskValue(undefined, item));
  if (typeof value === "object") return maskInputs(value as Record<string, unknown>);
  return value;
}

// Secret-looking inputs (by name or by value) become "***masked***", at any depth. Template values are kept.
export function maskInputs(inputs: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(inputs).map(([name, value]) => [name, maskValue(name, value)]));
}

function selectSteps(pipeline: PipelineDetail, stepKey?: string): PipelineStep[] | null {
  const steps = pipeline.steps ?? [];
  if (stepKey === undefined) {
    return steps;
  }
  const found = steps.filter((step) => step.key === stepKey);
  if (found.length === 0) {
    console.error(`Error: No step "${stepKey}" in this pipeline. Step keys: ${steps.map((step) => step.key).join(", ") || "(none)"}.`);
    process.exitCode = 1;
    return null;
  }
  return found;
}

function printStepInputs(steps: PipelineStep[]): void {
  let wasCut = false;
  for (const step of steps) {
    console.log(`${step.key} \u00b7 ${step.type ?? "-"} \u00b7 ${step.task_slug ?? step.workflow_slug ?? "-"}`);
    const entries = Object.entries(maskInputs(step.inputs ?? {}));
    if (entries.length === 0) {
      console.log("  (no inputs)");
    }
    for (const [name, raw] of entries) {
      if (typeof raw === "string" && raw.length > SHOW_CUT) wasCut = true;
      const value = typeof raw === "string" ? cut(raw) : raw;
      if (typeof value === "string" && value.includes("\n")) {
        console.log(`  ${name}: |`);
        for (const line of value.split("\n")) {
          console.log(`    ${line}`);
        }
      } else if (typeof value === "string") {
        console.log(`  ${name}: ${value}`);
      } else {
        const text = JSON.stringify(value) ?? "undefined";
        if (text.length > SHOW_CUT) wasCut = true;
        console.log(`  ${name}: ${cut(text)}`);
      }
    }
  }
  if (wasCut) {
    console.log(`(values cut at ${SHOW_CUT} chars; use --json for the whole values)`);
  }
}

function printDetail(pipeline: PipelineDetail): void {
  console.log(`${pipeline.name} (${pipeline.slug})`);
  console.log(pipeline.description);
  console.log("Parameters:");
  for (const param of specOf(pipeline)) {
    const required = param.required ? ", required" : "";
    const options = param.options
      ? ` -- options: ${param.options.map((o) => o.value).join(", ")}`
      : "";
    console.log(
      `  --param ${param.name}=<value>  (${param.type}${required}, default: ${JSON.stringify(param.default)})${options}`,
    );
  }
}

export async function showPipeline(
  slug: string,
  options: { project?: string; json?: boolean; inputs?: boolean; step?: string } = {},
): Promise<void> {
  if (options.step !== undefined && !options.inputs) {
    console.error("Error: --step needs --inputs.");
    process.exitCode = 1;
    return;
  }
  const pipeline = await resolvePipelineBySlug(slug, options.project);
  if (!pipeline) {
    return;
  }
  if (options.inputs) {
    const steps = selectSteps(pipeline, options.step);
    if (!steps) {
      return;
    }
    if (options.json) {
      console.log(
        JSON.stringify(
          steps.map((step) => ({
            key: step.key,
            type: step.type ?? null,
            task: step.task_slug ?? step.workflow_slug ?? null,
            inputs: maskInputs(step.inputs ?? {}),
          })),
          null,
          2,
        ),
      );
      return;
    }
    printDetail(pipeline);
    printStepInputs(steps);
    return;
  }
  if (options.json) {
    console.log(JSON.stringify(modelPins(pipeline), null, 2));
    return;
  }
  printDetail(pipeline);
  const rows = modelPins(pipeline);
  if (rows.length > 0) {
    console.log("Steps (step key \u00b7 type \u00b7 task \u00b7 model pin):");
    for (const r of rows) {
      const pin = r.model === null ? "-" : r.model_default !== null ? `${r.model} (default: ${JSON.stringify(r.model_default)})` : r.model;
      console.log(`  ${r.key} \u00b7 ${r.type} \u00b7 ${r.task} \u00b7 ${pin}`);
    }
  }
}

// Parse repeated `--set name=value`: split on the first "=" only, value kept verbatim.
export function parseSets(pairs: string[], allowMarker = false): Array<[string, string]> {
  return pairs.map((pair) => {
    const at = pair.indexOf("=");
    if (at === -1) throw new Error(`Invalid --set "${pair}" -- expected name=value.`);
    const name = pair.slice(0, at);
    if (name.trim() === "") throw new Error(`Invalid --set "${pair}" -- the input name must not be empty.`);
    const value = pair.slice(at + 1);
    if (!allowMarker && TRUNCATION_MARKER.test(value)) {
      throw new Error(
        `--set ${name}: the value contains a "... (+N chars)" marker, which \`pipelines show\` adds when it cuts a long value. It is not the real text. Use \`show --inputs --json\` for the whole value, or pass --allow-marker if the marker is really part of the text.`,
      );
    }
    return [name, value];
  });
}

// Set existing inputs of one step. Refuses (throws) before anything is written if the step or an input does not exist.
// Other steps and other inputs are returned unchanged.
export function setStepInputs(
  steps: PipelineStep[],
  key: string,
  sets: Array<[string, string]>,
): { steps: PipelineStep[]; changes: Array<{ name: string; old: unknown; value: string }> } {
  const index = steps.findIndex((step) => step.key === key);
  if (index === -1) {
    throw new Error(`No step "${key}" in this pipeline. Steps: ${steps.map((s) => s.key).join(", ") || "(none)"}.`);
  }
  const inputs = steps[index]!.inputs ?? {};
  const names = Object.keys(inputs);
  for (const [name] of sets) {
    if (!Object.prototype.hasOwnProperty.call(inputs, name)) {
      throw new Error(`Step "${key}" has no input "${name}". Its inputs: ${names.length ? names.join(", ") : "(none)"}.`);
    }
  }
  for (const [name] of sets) {
    const old = inputs[name];
    if (typeof old !== "string") {
      const type = old === null ? "null" : Array.isArray(old) ? "array" : typeof old;
      throw new Error(`Input "${name}" of step "${key}" is a ${type}; --set only sets text inputs.`);
    }
  }
  const next = { ...inputs };
  const changes = sets.map(([name, value]) => {
    const change = { name, old: next[name], value };
    next[name] = value;
    return change;
  });
  return { steps: steps.map((step, i) => (i === index ? { ...step, inputs: next } : step)), changes };
}

const SHOW_CUT = 200;
// The marker `cut` appends. A value containing it came from cut output and is not the real text.
export const TRUNCATION_MARKER = /\.\.\. \(\+\d+ chars\)/;
function cut(text: string): string {
  return text.length > SHOW_CUT ? `${text.slice(0, SHOW_CUT)}... (+${text.length - SHOW_CUT} chars)` : text;
}
function shown(name: string, value: unknown): string {
  const masked = maskValue(name, value);
  return cut(typeof masked === "string" ? masked : JSON.stringify(masked));
}

// Change one step's model pin and/or inputs. Reads the definition, changes only that step,
// and PATCHes the whole steps array back (the backend validates it as one array).
export async function updateStep(
  slug: string,
  options: { step: string; model?: string; set?: string[]; dryRun?: boolean; allowMarker?: boolean; project?: string },
): Promise<void> {
  const model = options.model?.trim();
  if (options.model !== undefined && !model) {
    console.error("Error: --model must not be empty.");
    process.exitCode = 1;
    return;
  }
  if (model === undefined && !(options.set && options.set.length > 0)) {
    console.error("Error: give --model and/or --set <name>=<value>.");
    process.exitCode = 1;
    return;
  }
  let sets: Array<[string, string]>;
  try {
    sets = parseSets(options.set ?? [], options.allowMarker);
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
    return;
  }
  const pipeline = await resolvePipelineBySlug(slug, options.project);
  if (!pipeline) return;
  const lines: string[] = [];
  let steps = pipeline.steps ?? [];
  try {
    if (model !== undefined) {
      const change = setStepModel(pipeline, options.step, model);
      steps = change.steps;
      lines.push(`${change.input} ${change.old ?? "(none)"} -> ${model}`);
    }
    if (sets.length > 0) {
      if (model !== undefined) {
        const pinned = modelInputName(steps.find((step) => step.key === options.step)?.inputs ?? {});
        if (pinned !== undefined && sets.some(([name]) => name === pinned)) {
          throw new Error(`--set ${pinned} conflicts with --model (both set the step's model input). Use one.`);
        }
      }
      const change = setStepInputs(steps, options.step, sets);
      steps = change.steps;
      for (const c of change.changes) lines.push(`${c.name}\n    before: ${shown(c.name, c.old)}\n    after:  ${shown(c.name, c.value)}`);
    }
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
    return;
  }
  if (options.dryRun) {
    console.log(`Dry run, nothing written. Step "${options.step}" of "${pipeline.name}" would change:`);
    for (const line of lines) console.log(`  ${line}`);
    return;
  }
  const updated = await handleApiResponse<PipelineDetail>(
    apiFetch(`/pipelines/${pipeline.id}`, {
      method: "PATCH",
      body: JSON.stringify({ steps }),
    }),
  );
  if (!updated) return;
  if (sets.length === 0) {
    console.log(`Step "${options.step}" of "${pipeline.name}": ${lines[0]}`);
    return;
  }
  console.log(`Step "${options.step}" of "${pipeline.name}":`);
  for (const line of lines) console.log(`  ${line}`);
}

function parseParamOverrides(pairs: string[]): Record<string, string> {
  const overrides: Record<string, string> = {};
  for (const pair of pairs) {
    const separatorIndex = pair.indexOf("=");
    if (separatorIndex === -1) {
      throw new Error(`Invalid --param "${pair}" -- expected key=value.`);
    }
    overrides[pair.slice(0, separatorIndex)] = pair.slice(separatorIndex + 1);
  }
  return overrides;
}

export async function startPipelineRun(
  slug: string,
  options: { project?: string; name?: string; param: string[] },
): Promise<void> {
  const pipeline = await resolvePipelineBySlug(slug, options.project);
  if (!pipeline) {
    return;
  }

  let overrides: Record<string, string>;
  try {
    overrides = parseParamOverrides(options.param);
  } catch (error) {
    console.error(error instanceof Error ? `Error: ${error.message}` : "Error: invalid --param.");
    process.exitCode = 1;
    return;
  }

  const inputs: Record<string, unknown> = {};
  for (const param of specOf(pipeline)) {
    inputs[param.name] = param.name in overrides ? overrides[param.name] : param.default;
  }

  const pipelineRun = await handleApiResponse<PipelineRunSummary>(
    apiFetch("/pipeline-runs", {
      method: "POST",
      body: JSON.stringify({
        definitionSlug: slug,
        projectId: options.project,
        name: options.name,
        inputs,
      }),
    }),
  );
  if (!pipelineRun) {
    return;
  }

  console.log(
    `Pipeline run ${pipelineRun.id} "${pipelineRun.name}" ${pipelineRun.status} (pipeline: ${slug}, project: ${pipelineRun.project_id}).`,
  );
  console.log(`Check status with \`88eggs pipeline-runs status ${pipelineRun.id}\`.`);
}

export async function listPipelineRuns(options: {
  project?: string;
  page?: string;
  limit?: string;
}): Promise<void> {
  const params = new URLSearchParams();
  if (options.project) params.set("projectId", options.project);
  if (options.page) params.set("page", options.page);
  if (options.limit) params.set("limit", options.limit);
  const query = params.toString() ? `?${params.toString()}` : "";

  const body = await handleApiResponse<PipelineRunListResponse>(
    apiFetch(`/pipeline-runs${query}`),
  );
  if (!body) {
    return;
  }
  if (body.pipeline_runs.length === 0) {
    console.log("No pipeline runs found.");
    return;
  }
  for (const pipelineRun of body.pipeline_runs) {
    const name = pipelineRun.name ? ` "${pipelineRun.name}"` : "";
    const step = pipelineRun.current_step_key ? ` -- at ${pipelineRun.current_step_key}` : "";
    console.log(`${pipelineRun.id}${name} -- ${pipelineRun.status}${step} -- project ${pipelineRun.project_id}`);
  }
  console.log(`-- page ${body.page} (limit ${body.limit}, total ${body.total})`);
}

export async function pipelineRunStatus(pipelineRunId: string): Promise<void> {
  const pipelineRun = await handleApiResponse<PipelineRunDetail>(
    apiFetch(`/pipeline-runs/${pipelineRunId}`),
  );
  if (!pipelineRun) {
    return;
  }

  console.log(`Pipeline run: ${pipelineRun.id}`);
  if (pipelineRun.name) {
    console.log(`Name: ${pipelineRun.name}`);
  }
  console.log(`Status: ${pipelineRun.status}`);
  if (pipelineRun.current_step_key) {
    console.log(`Current step: ${pipelineRun.current_step_key}`);
  }
  if (pipelineRun.error) {
    // A blocked run isn't an error: say what it is.
    console.log(`${pipelineRun.status === "blocked" ? "Blocked (upload cap; the item goes back in the queue)" : "Error"}: ${pipelineRun.error}`);
  }
  if (pipelineRun.cost_usd !== null) {
    console.log(`Cost: $${pipelineRun.cost_usd}`);
  }
  console.log("Steps:");
  for (const step of pipelineRun.steps) {
    const state = pipelineRun.step_state[step.key];
    const status = state?.status ?? (state?.review ? (state.review.state ?? "pending review") : "not started");
    const taskRun = state?.task_run_id ? ` -- task run ${state.task_run_id}` : "";
    const review =
      step.type === "review" && pipelineRun.status === "to_be_reviewed" && pipelineRun.current_step_key === step.key
        ? " -- AWAITING REVIEW (see `pipeline-runs review`)"
        : "";
    console.log(`  ${step.key} (${step.type}) -- ${status}${taskRun}${review}`);
  }
}

// Approve (optionally overriding gate fields) or reject (re-roll) the
// pipeline run's current review step.
export async function reviewPipelineRun(
  pipelineRunId: string,
  options: { approve?: boolean; reject?: boolean; field: string[] },
): Promise<void> {
  if (options.approve === options.reject) {
    console.error("Error: pass exactly one of --approve or --reject.");
    process.exitCode = 1;
    return;
  }

  let fields: Record<string, string> | undefined;
  if (options.field.length > 0) {
    try {
      fields = parseParamOverrides(options.field);
    } catch (error) {
      console.error(error instanceof Error ? `Error: ${error.message}` : "Error: invalid --field.");
      process.exitCode = 1;
      return;
    }
  }

  const pipelineRun = await handleApiResponse<PipelineRunSummary>(
    apiFetch(`/pipeline-runs/${pipelineRunId}/review`, {
      method: "POST",
      body: JSON.stringify({ approved: Boolean(options.approve), fields }),
    }),
  );
  if (!pipelineRun) {
    return;
  }
  console.log(`Pipeline run ${pipelineRun.id} ${pipelineRun.status} -- decision recorded.`);
  console.log(`Check progress with \`88eggs pipeline-runs status ${pipelineRun.id}\`.`);
}

export async function retryPipelineRun(pipelineRunId: string): Promise<void> {
  const pipelineRun = await handleApiResponse<PipelineRunSummary>(
    apiFetch(`/pipeline-runs/${pipelineRunId}/retry`, { method: "POST" }),
  );
  if (!pipelineRun) {
    return;
  }
  console.log(`Pipeline run ${pipelineRun.id} ${pipelineRun.status} -- retrying from ${pipelineRun.current_step_key ?? "the failed step"}.`);
}

export async function clonePipeline(slug: string, options: { project?: string } = {}): Promise<void> {
  const def = await resolvePipelineBySlug(slug, options.project);
  if (!def) return;
  const clone = await handleApiResponse<{ id: string; slug: string; name: string }>(
    apiFetch(`/pipelines/${def.id}/clone`, { method: "POST" }),
  );
  if (!clone) return;
  console.log(`Cloned "${def.name}" -> ${clone.id} "${clone.name}" (slug: ${clone.slug}).`);
}

export async function publishPipeline(
  slug: string,
  options: { name?: string; description?: string; project?: string },
): Promise<void> {
  const def = await resolvePipelineBySlug(slug, options.project);
  if (!def) return;
  const tpl = await handleApiResponse<{ id: string; name: string }>(
    apiFetch(`/pipelines/${def.id}/publish`, {
      method: "POST",
      body: JSON.stringify({ name: options.name, description: options.description }),
    }),
  );
  if (!tpl) return;
  console.log(`Published "${def.name}" as template ${tpl.id} "${tpl.name}".`);
}

async function setPipelineStatus(slug: string, status: "active" | "archived", project?: string): Promise<void> {
  // Restoring means the pipeline is archived now, so it is only in the archived list.
  const def = await resolvePipelineBySlug(slug, project, status === "active" ? "archived" : undefined);
  if (!def) return;
  const updated = await handleApiResponse<{ id: string; name: string }>(
    apiFetch(`/pipelines/${def.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  );
  if (!updated) return;
  console.log(`${status === "archived" ? "Archived" : "Restored"} pipeline "${def.name}".`);
}

export async function archivePipeline(slug: string, options: { project?: string } = {}): Promise<void> {
  await setPipelineStatus(slug, "archived", options.project);
}

export async function restorePipeline(slug: string, options: { project?: string } = {}): Promise<void> {
  await setPipelineStatus(slug, "active", options.project);
}

function specOf(item: { inputs?: PipelineParameter[]; parameters?: PipelineParameter[] }): PipelineParameter[] {
  return item.inputs ?? item.parameters ?? [];
}
