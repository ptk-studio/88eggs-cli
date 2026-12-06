import { apiFetch, handleApiResponse } from "../lib/api.js";

type TaskRun = {
  id: string;
  task_id: string;
  project_id: string;
  created_by: string;
  // The task run's submitted field values and its outputs (non-asset result
  // JSON, e.g. a published YouTube URL -- null until produced).
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown> | null;
  name: string | null;
  // "blocked": an upload cap stopped it before it ran (88eggs-backend#384) -- terminal, not a failure.
  status: "queued" | "accepted" | "running" | "succeeded" | "failed" | "blocked";
  error: string | null;
  cost_usd: number | null;
  created_at: string;
  updated_at: string;
};

// GET /task-runs/:taskRunId adds the model call's own fields, stamped by the
// worker as it runs the task run.
type TaskRunDetail = TaskRun & {
  model: string | null;
  model_provider: string | null;
  result_asset_id: string | null;
};

type TaskRunListResponse = {
  task_runs: TaskRun[];
  page: number;
  limit: number;
  total: number;
};

function formatTaskRunLine(taskRun: TaskRun): string {
  const name = taskRun.name ? ` "${taskRun.name}"` : "";
  return `${taskRun.id}${name} -- ${taskRun.status} -- task ${taskRun.task_id} -- project ${taskRun.project_id}`;
}

// No project -> GET /task-runs (every accessible project); with one ->
// GET /projects/:projectId/task-runs -- same split as listAssets.
// --json sets ?models=1 (task_slug, pipeline, step key, error, input_models: model inputs only, never prompts) and prints the rows.
// --all walks every page (100 a page, the server's cap) and stops at `total`, so a long list is never cut without saying so.
export async function listTaskRuns(options: {
  project?: string;
  page?: string;
  limit?: string;
  since?: string;
  until?: string;
  all?: boolean;
  json?: boolean;
}): Promise<void> {
  const path = options.project ? `/projects/${options.project}/task-runs` : "/task-runs";
  const build = (page: string | undefined, limit: string | undefined): string => {
    const params = new URLSearchParams();
    if (page) params.set("page", page);
    if (limit) params.set("limit", limit);
    if (options.since) params.set("since", options.since);
    if (options.until) params.set("until", options.until);
    if (options.json) params.set("models", "1");
    return params.toString() ? `${path}?${params.toString()}` : path;
  };

  let rows: TaskRun[] = [];
  let last: TaskRunListResponse | null = null;
  if (options.all) {
    for (let page = 1; ; page++) {
      const body = await handleApiResponse<TaskRunListResponse>(apiFetch(build(String(page), "100")));
      if (!body) return;
      last = body;
      rows = rows.concat(body.task_runs);
      if (body.task_runs.length === 0 || rows.length >= body.total) break;
    }
  } else {
    last = await handleApiResponse<TaskRunListResponse>(apiFetch(build(options.page, options.limit)));
    if (!last) return;
    rows = last.task_runs;
  }

  if (options.json) {
    console.log(JSON.stringify(rows, null, 2));
    return;
  }
  if (rows.length === 0) {
    console.log("No task runs found.");
    return;
  }
  for (const taskRun of rows) {
    console.log(formatTaskRunLine(taskRun));
  }
  console.log(
    options.all
      ? `-- all ${rows.length} of ${last?.total ?? rows.length}`
      : `-- page ${last?.page} (limit ${last?.limit}, total ${last?.total})`,
  );
}

export async function taskRunStatus(taskRunId: string): Promise<void> {
  const taskRun = await handleApiResponse<TaskRunDetail>(apiFetch(`/task-runs/${taskRunId}`));
  if (!taskRun) {
    return;
  }

  console.log(`Task run: ${taskRun.id}`);
  if (taskRun.name) {
    console.log(`Name: ${taskRun.name}`);
  }
  console.log(`Task: ${taskRun.task_id}`);
  console.log(`Project: ${taskRun.project_id}`);
  console.log(`Status: ${taskRun.status}${taskRun.status === "blocked" ? " (an upload cap; not a failure, nothing posted or charged)" : ""}`);
  if (taskRun.model) {
    console.log(`Model: ${taskRun.model}${taskRun.model_provider ? ` (${taskRun.model_provider})` : ""}`);
  }
  if (taskRun.cost_usd !== null) {
    console.log(`Cost: $${taskRun.cost_usd}`);
  }
  if (taskRun.result_asset_id) {
    console.log(`Result asset: ${taskRun.result_asset_id}`);
  }
  if (taskRun.error) {
    console.log(`${taskRun.status === "blocked" ? "Why" : "Error"}: ${taskRun.error}`);
  }
  console.log(`Updated: ${taskRun.updated_at}`);

  if (taskRun.outputs && Object.keys(taskRun.outputs).length > 0) {
    console.log(`Outputs: ${JSON.stringify(taskRun.outputs)}`);
  }
}
