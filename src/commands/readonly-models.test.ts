import { afterEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();
vi.mock("../lib/api.js", async () => {
  const actual = await vi.importActual<typeof import("../lib/api.js")>("../lib/api.js");
  return { ...actual, apiFetch: (...args: unknown[]) => apiFetch(...args) };
});
const { listTaskRuns } = await import("./task-runs.js");
const { listPipelines } = await import("./pipelines.js");
const { showPipelineSet } = await import("./pipeline-sets.js");

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const run = (n: number) => ({ id: `r${n}`, task_id: "t", project_id: "p", status: "succeeded", name: null });
const runs = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => run(from + i));
const pl = (n: number) => ({ id: `id${n}`, slug: `slug-${n}`, name: `P${n}`, description: "d", created_at: "x" });
const out = () => {
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((l) => { lines.push(String(l)); });
  return lines;
};

describe("read-only model audit (CLI)", () => {
  afterEach(() => { apiFetch.mockReset(); vi.restoreAllMocks(); });

  it("task-runs list sends since/until and --json adds models=1", async () => {
    apiFetch.mockResolvedValue(json({ task_runs: [{ ...run(1), input_models: { model: "m" } }], page: 1, limit: 20, total: 1 }));
    const lines = out();
    await listTaskRuns({ since: "2026-12-03", until: "2026-12-06", json: true });
    expect(String(apiFetch.mock.calls[0][0])).toBe("/task-runs?since=2026-12-03&until=2026-12-06&models=1");
    expect(JSON.parse(lines[0] ?? "[]")[0].input_models).toEqual({ model: "m" });
  });

  it("task-runs list --all walks past 100 and stops at the total", async () => {
    apiFetch
      .mockResolvedValueOnce(json({ task_runs: runs(1, 100), page: 1, limit: 100, total: 230 }))
      .mockResolvedValueOnce(json({ task_runs: runs(101, 200), page: 2, limit: 100, total: 230 }))
      .mockResolvedValueOnce(json({ task_runs: runs(201, 230), page: 3, limit: 100, total: 230 }));
    const lines = out();
    await listTaskRuns({ all: true, project: "p1" });
    expect(apiFetch).toHaveBeenCalledTimes(3);
    expect(String(apiFetch.mock.calls[2][0])).toBe("/projects/p1/task-runs?page=3&limit=100");
    expect(lines).toHaveLength(231);
    expect(lines[230]).toBe("-- all 230 of 230");
  });

  it("pipelines list names the page and the total, and says what was cut", async () => {
    apiFetch.mockResolvedValue(json({ pipelines: [pl(1), pl(2)], page: 1, limit: 2, total: 5 }));
    const lines = out();
    await listPipelines({ project: "p1" });
    expect(lines.at(-1)).toBe("-- page 1 (limit 2, total 5) -- 3 more: use --all or --page");
  });

  it("pipelines list --all pages to the total; --json prints the rows", async () => {
    apiFetch
      .mockResolvedValueOnce(json({ pipelines: Array.from({ length: 100 }, (_, i) => pl(i)), page: 1, limit: 100, total: 130 }))
      .mockResolvedValueOnce(json({ pipelines: Array.from({ length: 30 }, (_, i) => pl(100 + i)), page: 2, limit: 100, total: 130 }));
    const lines = out();
    await listPipelines({ all: true, json: true });
    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(JSON.parse(lines[0] ?? "[]")).toHaveLength(130);
  });

  it("pipeline-sets show --published --json reads published-models by set id", async () => {
    apiFetch
      .mockResolvedValueOnce(json({ sets: [{ id: "set1", slug: "ssb", project_id: "p" }], total: 1 }))
      .mockResolvedValueOnce(json({ published_version: 3, steps: [{ published_version: 3, step: "s", child_pipeline: "c", step_key: "k", task: "t", model: "gemini-2.5-flash" }] }));
    const lines = out();
    await showPipelineSet("ssb", { published: true, json: true });
    expect(String(apiFetch.mock.calls[1][0])).toBe("/pipeline-sets/set1/published-models");
    expect(JSON.parse(lines[0] ?? "[]")[0].model).toBe("gemini-2.5-flash");
  });
});
