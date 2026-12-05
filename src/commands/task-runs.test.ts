import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/api.js", () => ({
  apiFetch: vi.fn(),
  handleApiResponse: vi.fn(),
}));

import { apiFetch, handleApiResponse } from "../lib/api.js";
import { listTaskRuns, taskRunStatus } from "./task-runs.js";

const mockedApiFetch = vi.mocked(apiFetch);
const mockedHandleApiResponse = vi.mocked(handleApiResponse);

// Opaque value standing in for whatever apiFetch returns; we only check it is
// forwarded untouched to handleApiResponse.
const fetchResult = { __fetch: "result" };

function makeTaskRun(overrides: Record<string, unknown> = {}) {
  return {
    id: "run-1",
    task_id: "task-1",
    project_id: "proj-1",
    created_by: "user-1",
    inputs: {},
    outputs: null,
    name: null,
    status: "queued",
    error: null,
    cost_usd: null,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-02T00:00:00Z",
    ...overrides,
  };
}

function makeTaskRunDetail(overrides: Record<string, unknown> = {}) {
  return {
    ...makeTaskRun(),
    model: null,
    model_provider: null,
    result_asset_id: null,
    ...overrides,
  };
}

let logSpy: ReturnType<typeof vi.spyOn>;

function loggedLines(): unknown[] {
  return logSpy.mock.calls.map((call) => call[0]);
}

beforeEach(() => {
  mockedApiFetch.mockReset();
  mockedHandleApiResponse.mockReset();
  mockedApiFetch.mockReturnValue(fetchResult as never);
  logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  logSpy.mockRestore();
});

describe("listTaskRuns", () => {
  it("fetches /task-runs with no query when no options are given", async () => {
    mockedHandleApiResponse.mockResolvedValue({ task_runs: [], page: 1, limit: 20, total: 0 } as never);

    await listTaskRuns({});

    expect(mockedApiFetch).toHaveBeenCalledTimes(1);
    expect(mockedApiFetch).toHaveBeenCalledWith("/task-runs");
    expect(mockedHandleApiResponse).toHaveBeenCalledWith(fetchResult);
  });

  it("fetches the project-scoped path when a project is given", async () => {
    mockedHandleApiResponse.mockResolvedValue({ task_runs: [], page: 1, limit: 20, total: 0 } as never);

    await listTaskRuns({ project: "p1" });

    expect(mockedApiFetch).toHaveBeenCalledWith("/projects/p1/task-runs");
  });

  it("appends page and limit as query params", async () => {
    mockedHandleApiResponse.mockResolvedValue({ task_runs: [], page: 2, limit: 10, total: 0 } as never);

    await listTaskRuns({ project: "p1", page: "2", limit: "10" });

    expect(mockedApiFetch).toHaveBeenCalledWith("/projects/p1/task-runs?page=2&limit=10");
  });

  it("includes only the params that are set and skips empty strings", async () => {
    mockedHandleApiResponse.mockResolvedValue({ task_runs: [], page: 1, limit: 5, total: 0 } as never);

    await listTaskRuns({ page: "", limit: "5" });

    expect(mockedApiFetch).toHaveBeenCalledWith("/task-runs?limit=5");
  });

  it("prints nothing when the API response handler returns no body", async () => {
    mockedHandleApiResponse.mockResolvedValue(null as never);

    await listTaskRuns({});

    expect(logSpy).not.toHaveBeenCalled();
  });

  it("prints a message when there are no task runs", async () => {
    mockedHandleApiResponse.mockResolvedValue({ task_runs: [], page: 1, limit: 20, total: 0 } as never);

    await listTaskRuns({});

    expect(loggedLines()).toEqual(["No task runs found."]);
  });

  it("prints one line per task run followed by a pagination footer", async () => {
    mockedHandleApiResponse.mockResolvedValue({
      task_runs: [
        makeTaskRun({ id: "r1", name: "First", status: "running", task_id: "t1", project_id: "p1" }),
        makeTaskRun({ id: "r2", name: null, status: "blocked", task_id: "t2", project_id: "p2" }),
      ],
      page: 3,
      limit: 2,
      total: 7,
    } as never);

    await listTaskRuns({});

    expect(loggedLines()).toEqual([
      'r1 "First" -- running -- task t1 -- project p1',
      "r2 -- blocked -- task t2 -- project p2",
      "-- page 3 (limit 2, total 7)",
    ]);
  });
});

describe("taskRunStatus", () => {
  it("fetches the task run by id", async () => {
    mockedHandleApiResponse.mockResolvedValue(makeTaskRunDetail() as never);

    await taskRunStatus("run-42");

    expect(mockedApiFetch).toHaveBeenCalledWith("/task-runs/run-42");
    expect(mockedHandleApiResponse).toHaveBeenCalledWith(fetchResult);
  });

  it("prints nothing when the API response handler returns no body", async () => {
    mockedHandleApiResponse.mockResolvedValue(null as never);

    await taskRunStatus("run-1");

    expect(logSpy).not.toHaveBeenCalled();
  });

  it("prints only the always-present fields for a minimal task run", async () => {
    mockedHandleApiResponse.mockResolvedValue(makeTaskRunDetail() as never);

    await taskRunStatus("run-1");

    expect(loggedLines()).toEqual([
      "Task run: run-1",
      "Task: task-1",
      "Project: proj-1",
      "Status: queued",
      "Updated: 2024-01-02T00:00:00Z",
    ]);
  });

  it("prints every optional field in order when present", async () => {
    mockedHandleApiResponse.mockResolvedValue(
      makeTaskRunDetail({
        name: "My run",
        status: "failed",
        model: "gpt-x",
        model_provider: "openai",
        cost_usd: 0.25,
        result_asset_id: "asset-9",
        error: "boom",
        outputs: { url: "https://youtu.be/abc" },
      }) as never,
    );

    await taskRunStatus("run-1");

    expect(loggedLines()).toEqual([
      "Task run: run-1",
      "Name: My run",
      "Task: task-1",
      "Project: proj-1",
      "Status: failed",
      "Model: gpt-x (openai)",
      "Cost: $0.25",
      "Result asset: asset-9",
      "Error: boom",
      "Updated: 2024-01-02T00:00:00Z",
      'Outputs: {"url":"https://youtu.be/abc"}',
    ]);
  });

  it("explains blocked status and labels its error as the reason", async () => {
    mockedHandleApiResponse.mockResolvedValue(
      makeTaskRunDetail({ status: "blocked", error: "upload cap reached" }) as never,
    );

    await taskRunStatus("run-1");

    const lines = loggedLines();
    expect(lines).toContain("Status: blocked (an upload cap; not a failure, nothing posted or charged)");
    expect(lines).toContain("Why: upload cap reached");
    expect(lines).not.toContain("Error: upload cap reached");
  });

  it("prints the model without a provider suffix when the provider is missing", async () => {
    mockedHandleApiResponse.mockResolvedValue(makeTaskRunDetail({ model: "claude" }) as never);

    await taskRunStatus("run-1");

    expect(loggedLines()).toContain("Model: claude");
  });

  it("omits the model line when only a provider is set", async () => {
    mockedHandleApiResponse.mockResolvedValue(makeTaskRunDetail({ model_provider: "openai" }) as never);

    await taskRunStatus("run-1");

    expect(loggedLines().some((line) => String(line).startsWith("Model:"))).toBe(false);
  });

  it("prints a zero cost rather than hiding it", async () => {
    mockedHandleApiResponse.mockResolvedValue(makeTaskRunDetail({ cost_usd: 0 }) as never);

    await taskRunStatus("run-1");

    expect(loggedLines()).toContain("Cost: $0");
  });

  it("does not print outputs when the outputs object is empty", async () => {
    mockedHandleApiResponse.mockResolvedValue(makeTaskRunDetail({ outputs: {} }) as never);

    await taskRunStatus("run-1");

    expect(loggedLines().some((line) => String(line).startsWith("Outputs:"))).toBe(false);
  });
});
