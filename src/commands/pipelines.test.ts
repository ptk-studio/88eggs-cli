import { afterEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();
vi.mock("../lib/api.js", async () => {
  const actual = await vi.importActual<typeof import("../lib/api.js")>("../lib/api.js");
  return { ...actual, apiFetch: (...args: unknown[]) => apiFetch(...args) };
});
const { maskInputs, showPipeline, updateStep, startPipelineRun, clonePipeline, archivePipeline, restorePipeline } = await import("./pipelines.js");

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const pl = (n: number, over: Record<string, unknown> = {}) => ({ id: `id${n}`, slug: `slug-${n}`, name: `Pipeline ${n}`, description: "d", project_id: "p1", created_at: "2026-11-19", ...over });
const page = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => pl(from + i));
const out = () => {
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((l) => { lines.push(String(l)); });
  return lines;
};
const errs = () => {
  const lines: string[] = [];
  vi.spyOn(console, "error").mockImplementation((l) => { lines.push(String(l)); });
  return lines;
};

describe("pipelines: a slug is looked up on every page (#44)", () => {
  afterEach(() => { apiFetch.mockReset(); vi.restoreAllMocks(); process.exitCode = 0; });

  it("show: a slug on page 2 is found (100 on page 1, 130 in all)", async () => {
    apiFetch
      .mockResolvedValueOnce(json({ pipelines: page(1, 100), total: 130, page: 1, limit: 100 }))
      .mockResolvedValueOnce(json({ pipelines: page(101, 130), total: 130, page: 2, limit: 100 }))
      .mockResolvedValueOnce(json({ ...pl(125), inputs: [] }));
    const lines = out();
    await showPipeline("slug-125");
    expect(String(apiFetch.mock.calls[0][0])).toContain("limit=100");
    expect(String(apiFetch.mock.calls[0][0])).toContain("page=1");
    expect(String(apiFetch.mock.calls[1][0])).toContain("page=2");
    expect(String(apiFetch.mock.calls[2][0])).toBe("/pipelines/id125");
    expect(lines[0]).toBe("Pipeline 125 (slug-125)");
    expect(process.exitCode).not.toBe(1);
  });

  it("show: stops paging once total is reached, and says not found for a slug that is on no page", async () => {
    apiFetch.mockResolvedValueOnce(json({ pipelines: page(1, 30), total: 30 }));
    const e = errs();
    await showPipeline("nope");
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(e[0]).toBe('Error: No pipeline found with slug "nope".');
    expect(process.exitCode).toBe(1);
  });

  it("a slug in two projects without --project is an error naming both, never the first match", async () => {
    apiFetch.mockResolvedValueOnce(json({ pipelines: [pl(1, { slug: "dup", project_id: "pA" }), pl(2, { slug: "dup", project_id: "pB" })], total: 2 }));
    const e = errs();
    await showPipeline("dup");
    expect(apiFetch).toHaveBeenCalledTimes(1);   // no detail read of either one
    expect(e[0]).toContain("pA");
    expect(e[0]).toContain("pB");
    expect(e[0]).toContain("--project");
    expect(e[0]).toContain("id1");   // the match lines carry id, name and project
    expect(e[0]).toContain("Pipeline 2");
    expect(process.exitCode).toBe(1);
  });

  it("clone and archive with a shared slug stop with the list of matches and make no write call (#27)", async () => {
    const two = () => json({ pipelines: [pl(1, { slug: "dup", project_id: "pA" }), pl(2, { slug: "dup", project_id: "pB" })], total: 2 });
    const e = errs();
    apiFetch.mockResolvedValueOnce(two());
    await clonePipeline("dup");
    apiFetch.mockResolvedValueOnce(two());
    await archivePipeline("dup");
    expect(apiFetch).toHaveBeenCalledTimes(2);   // the two list reads only: no POST clone, no PATCH
    for (const call of apiFetch.mock.calls) expect(String(call[0])).toMatch(/^\/pipelines\?/);
    expect(e).toHaveLength(2);
    expect(e[0]).toContain("nothing was changed");
    expect(e[1]).toContain("pB");
    expect(process.exitCode).toBe(1);
  });

  it("clone --project: the one in that project is cloned (the list is scoped), not the other project's", async () => {
    apiFetch
      .mockResolvedValueOnce(json({ pipelines: [pl(2, { slug: "dup", project_id: "pB" })], total: 1 }))
      .mockResolvedValueOnce(json({ ...pl(2, { slug: "dup", project_id: "pB" }), inputs: [] }))
      .mockResolvedValueOnce(json({ id: "new1", slug: "dup-copy", name: "Pipeline 2 copy" }));
    out();
    await clonePipeline("dup", { project: "pB" });
    expect(String(apiFetch.mock.calls[0][0])).toContain("projectId=pB");
    expect(String(apiFetch.mock.calls[2][0])).toBe("/pipelines/id2/clone");
    expect(process.exitCode).not.toBe(1);
  });

  it("an id is accepted: it names one pipeline even when its slug is shared", async () => {
    apiFetch
      .mockResolvedValueOnce(json({ pipelines: [pl(1, { slug: "dup", project_id: "pA" }), pl(2, { slug: "dup", project_id: "pB" })], total: 2 }))
      .mockResolvedValueOnce(json({ ...pl(2, { slug: "dup", project_id: "pB" }), inputs: [] }));
    out();
    await showPipeline("id2");
    expect(String(apiFetch.mock.calls[1][0])).toBe("/pipelines/id2");
    expect(process.exitCode).not.toBe(1);
  });

  it("start --project: passes the project as projectId, so the one in that project is found", async () => {
    apiFetch
      .mockResolvedValueOnce(json({ pipelines: [pl(2, { slug: "dup", project_id: "pB" })], total: 1 }))
      .mockResolvedValueOnce(json({ ...pl(2, { slug: "dup", project_id: "pB" }), inputs: [] }))
      .mockResolvedValueOnce(json({ id: "run1", name: null, status: "running", project_id: "pB" }, 201));
    out();
    await startPipelineRun("dup", { project: "pB", param: [] });
    expect(String(apiFetch.mock.calls[0][0])).toContain("projectId=pB");
    expect(String(apiFetch.mock.calls[1][0])).toBe("/pipelines/id2");
  });

  it("show --project: passes the project, so the slug in that project is found and the other is not an error", async () => {
    apiFetch
      .mockResolvedValueOnce(json({ pipelines: [pl(1, { slug: "dup", project_id: "pA" })], total: 1 }))
      .mockResolvedValueOnce(json({ ...pl(1, { slug: "dup", project_id: "pA" }), inputs: [] }));
    const lines = out();
    await showPipeline("dup", { project: "pA" });
    expect(String(apiFetch.mock.calls[0][0])).toContain("projectId=pA");
    expect(lines[0]).toBe("Pipeline 1 (dup)");
    expect(process.exitCode).not.toBe(1);
  });
});

describe("pipelines restore finds an archived pipeline (#46)", () => {
  afterEach(() => { apiFetch.mockReset(); vi.restoreAllMocks(); process.exitCode = 0; });

  // The backend lists active pipelines unless ?status=archived; a fake that honours that.
  const backend = (archived: unknown[], active: unknown[] = []) => (path: string, init?: RequestInit) => {
    if (path.startsWith("/pipelines?")) {
      const list = new URLSearchParams(path.split("?")[1]).get("status") === "archived" ? archived : active;
      return Promise.resolve(json({ pipelines: list, total: list.length, page: 1, limit: 100 }));
    }
    if (path === "/pipelines/id7" && !init?.method) return Promise.resolve(json({ ...pl(7), inputs: [] }));
    if (path === "/pipelines/id7" && init?.method === "PATCH") return Promise.resolve(json({ id: "id7", name: "Pipeline 7" }));
    throw new Error("unexpected " + path);
  };

  it("restore finds a slug that only the archived list has, and sets it active", async () => {
    const lines = out();
    apiFetch.mockImplementation(backend([pl(7)]));
    await restorePipeline("slug-7");
    expect(lines).toEqual(['Restored pipeline "Pipeline 7".']);
    const patch = apiFetch.mock.calls.find((c) => c[1]?.method === "PATCH");
    expect(patch).toBeDefined();
    if (!patch) throw new Error("expected PATCH call");
    expect(JSON.parse(patch[1].body)).toEqual({ status: "active" });
    expect(apiFetch.mock.calls[0]?.[0]).toContain("status=archived");
  });

  it("restore of a slug that is not archived says so and writes nothing", async () => {
    const e = errs();
    apiFetch.mockImplementation(backend([], [pl(7)]));
    await restorePipeline("slug-7");
    expect(e[0]).toContain('No archived pipeline found with slug "slug-7"');
    expect(process.exitCode).toBe(1);
    expect(apiFetch.mock.calls.some((c) => c[1]?.method === "PATCH")).toBe(false);
  });

  it("archive still looks in the active list only", async () => {
    out();
    apiFetch.mockImplementation(backend([], [pl(7)]));
    await archivePipeline("slug-7");
    expect(apiFetch.mock.calls[0]?.[0]).not.toContain("status=");
  });
});

describe("pipelines show: model pins", () => {
  afterEach(() => { apiFetch.mockReset(); vi.restoreAllMocks(); process.exitCode = 0; });
  const detail = {
    ...pl(7, { slug: "song", project_id: "pB" }),
    inputs: [{ name: "song_model", type: "select", label: "m", default: "suno/v5.5", required: false }],
    steps: [
      { key: "get_row", type: "task", task_slug: "ptk-studio/table-get-row-task", inputs: { table_id: "t" } },
      { key: "generate_script", type: "task", task_slug: "ptk-studio/text-generator-task", inputs: { model: "openrouter/openai/gpt-6-luna" } },
      { key: "generate_song", type: "task", task_slug: "ptk-studio/song-creator-task", inputs: { song_model: "{{pipeline.inputs.song_model}}" } },
    ],
  };
  const mockProject = () => apiFetch
    .mockResolvedValueOnce(json({ pipelines: [pl(7, { slug: "song", project_id: "pB" })], total: 1 }))
    .mockResolvedValueOnce(json(detail));

  it("with --project the pipeline is found, and each step prints key, type, task, pin", async () => {
    mockProject();
    const lines = out();
    await showPipeline("song", { project: "pB" });
    expect(String(apiFetch.mock.calls[0][0])).toContain("projectId=pB");
    expect(lines).toContain("  generate_script · task · ptk-studio/text-generator-task · openrouter/openai/gpt-6-luna");
    expect(lines).toContain("  get_row · task · ptk-studio/table-get-row-task · -");
  });

  it("without --project the same slug is not found", async () => {
    apiFetch.mockResolvedValueOnce(json({ pipelines: [pl(1)], total: 1 }));
    const e = errs();
    await showPipeline("song");
    expect(e[0]).toBe('Error: No pipeline found with slug "song".');
    expect(process.exitCode).toBe(1);
  });

  it("a template pin is shown as is, with the input's default", async () => {
    mockProject();
    const lines = out();
    await showPipeline("song", { project: "pB" });
    expect(lines).toContain('  generate_song · task · ptk-studio/song-creator-task · {{pipeline.inputs.song_model}} (default: "suno/v5.5")');
  });

  it("--json prints [{key, type, task, model, model_default}] and only that", async () => {
    mockProject();
    const lines = out();
    await showPipeline("song", { project: "pB", json: true });
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toEqual([
      { key: "get_row", type: "task", task: "ptk-studio/table-get-row-task", model: null, model_default: null },
      { key: "generate_script", type: "task", task: "ptk-studio/text-generator-task", model: "openrouter/openai/gpt-6-luna", model_default: null },
      { key: "generate_song", type: "task", task: "ptk-studio/song-creator-task", model: "{{pipeline.inputs.song_model}}", model_default: "suno/v5.5" },
    ]);
  });

  it("start --project looks the slug up in that project", async () => {
    apiFetch
      .mockResolvedValueOnce(json({ pipelines: [pl(7, { slug: "song" })], total: 1 }))
      .mockResolvedValueOnce(json({ ...detail, inputs: [] }))
      .mockResolvedValueOnce(json({ id: "r1", name: "n", status: "running", project_id: "pB" }));
    out();
    await startPipelineRun("song", { project: "pB", param: [] });
    expect(String(apiFetch.mock.calls[0][0])).toContain("projectId=pB");
  });
});

describe("pipelines update-step: change one step's model pin", () => {
  afterEach(() => { apiFetch.mockReset(); vi.restoreAllMocks(); process.exitCode = 0; });
  const detail = {
    ...pl(7, { slug: "song", project_id: "pB" }),
    inputs: [],
    steps: [
      { key: "get_row", type: "task", task_slug: "t-get", inputs: { table_id: "t" }, expose: { row: "row" } },
      { key: "generate_script", type: "task", task_slug: "t-script", inputs: { model: "old/model", prompt: "p" } },
      { key: "generate_song", type: "task", task_slug: "t-song", inputs: { song_model: "old/song" } },
    ],
  };
  const mockDetail = () => apiFetch
    .mockResolvedValueOnce(json({ pipelines: [pl(7, { slug: "song", project_id: "pB" })], total: 1 }))
    .mockResolvedValueOnce(json(detail));

  it("sets `model` and PATCHes the whole steps array with every other field kept", async () => {
    mockDetail();
    apiFetch.mockResolvedValueOnce(json({ ...detail, steps: [] }));
    const lines = out();
    await updateStep("song", { step: "generate_script", model: "new/model", project: "pB" });
    const [path, init] = apiFetch.mock.calls[2];
    expect(String(path)).toBe("/pipelines/id7");
    expect(init.method).toBe("PATCH");
    const body = JSON.parse(String(init.body));
    expect(body.steps[0]).toEqual(detail.steps[0]);
    expect(body.steps[1].inputs).toEqual({ model: "new/model", prompt: "p" });
    expect(body.steps[2]).toEqual(detail.steps[2]);
    expect(lines[0]).toBe('Step "generate_script" of "Pipeline 7": model old/model -> new/model');
  });

  it("sets the first *_model input when the step has no `model` (the pin `show` prints)", async () => {
    mockDetail();
    apiFetch.mockResolvedValueOnce(json(detail));
    out();
    await updateStep("song", { step: "generate_song", model: "suno/v6" });
    const body = JSON.parse(String(apiFetch.mock.calls[2][1].body));
    expect(body.steps[2].inputs.song_model).toBe("suno/v6");
    expect(body.steps[1]).toEqual(detail.steps[1]);
  });

  it("an unknown step exits 1, lists the step keys, and writes nothing", async () => {
    mockDetail();
    const e = errs();
    await updateStep("song", { step: "nope", model: "m" });
    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(e[0]).toContain("nope");
    expect(e[0]).toContain("get_row");
    expect(process.exitCode).toBe(1);
  });

  it("a step with no model input exits 1 and names its inputs", async () => {
    mockDetail();
    const e = errs();
    await updateStep("song", { step: "get_row", model: "m" });
    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(e[0]).toContain("no model input");
    expect(e[0]).toContain("table_id");
    expect(process.exitCode).toBe(1);
  });

  it("an empty --model is refused before any request", async () => {
    errs();
    await updateStep("song", { step: "generate_script", model: "  " });
    expect(apiFetch).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
  });
});

describe("pipelines update-step --set (0.15.0), show --full (0.16.0)", () => {
  afterEach(() => { apiFetch.mockReset(); vi.restoreAllMocks(); process.exitCode = 0; });
  const detail = {
    ...pl(8, { slug: "quiz", project_id: "pB" }),
    inputs: [],
    steps: [
      { key: "make", type: "task", task_slug: "t-make", inputs: { model: "m/1", prompt: "p" } },
      { key: "upload", type: "task", task_slug: "youtube-uploader-task", inputs: { title: "T", description: "old text", tags: "a" } },
    ],
  };
  const mockDetail = () => apiFetch
    .mockResolvedValueOnce(json({ pipelines: [pl(8, { slug: "quiz", project_id: "pB" })], total: 1 }))
    .mockResolvedValueOnce(json(detail));
  const patched = () => JSON.parse(String(apiFetch.mock.calls[2][1].body)).steps;

  it("sets one input; PATCHes the whole array; other steps and inputs unchanged", async () => {
    mockDetail();
    apiFetch.mockResolvedValueOnce(json(detail));
    out();
    await updateStep("quiz", { step: "upload", set: ["description=new text"] });
    expect(apiFetch.mock.calls[2][1].method).toBe("PATCH");
    const steps = patched();
    expect(steps[0]).toEqual(detail.steps[0]);
    expect(steps[1].inputs).toEqual({ title: "T", description: "new text", tags: "a" });
  });

  it("repeated --set changes several inputs, and works together with --model", async () => {
    mockDetail();
    apiFetch.mockResolvedValueOnce(json(detail));
    out();
    await updateStep("quiz", { step: "upload", set: ["title=T2", "tags=b,c"] });
    expect(patched()[1].inputs).toEqual({ title: "T2", description: "old text", tags: "b,c" });
    apiFetch.mockReset();
    mockDetail();
    apiFetch.mockResolvedValueOnce(json(detail));
    await updateStep("quiz", { step: "make", model: "m/2", set: ["prompt=q"] });
    expect(patched()[0].inputs).toEqual({ model: "m/2", prompt: "q" });
  });

  it("splits on the first = only and keeps the value verbatim", async () => {
    mockDetail();
    apiFetch.mockResolvedValueOnce(json(detail));
    out();
    const line = "Mochi List (free): https://apps.apple.com/app/id6762054793?ct=yq-desc-lister";
    await updateStep("quiz", { step: "upload", set: [`description=${line}\n  keep = this `] });
    expect(patched()[1].inputs.description).toBe(`${line}\n  keep = this `);
  });

  it("an unknown input is refused, lists the step's inputs, writes nothing", async () => {
    mockDetail();
    const e = errs();
    await updateStep("quiz", { step: "upload", set: ["nope=1"] });
    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(e[0]).toContain("nope");
    expect(e[0]).toContain("description");
    expect(process.exitCode).toBe(1);
  });

  it("an unknown step is refused and writes nothing", async () => {
    mockDetail();
    const e = errs();
    await updateStep("quiz", { step: "zzz", set: ["description=x"] });
    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(e[0]).toContain("make");
    expect(process.exitCode).toBe(1);
  });

  it("an empty name, or no =, is refused before any request", async () => {
    const e = errs();
    await updateStep("quiz", { step: "upload", set: ["=x"] });
    await updateStep("quiz", { step: "upload", set: ["abc"] });
    expect(apiFetch).not.toHaveBeenCalled();
    expect(e).toHaveLength(2);
    expect(process.exitCode).toBe(1);
  });

  it("refuses --set on a number, boolean or object input (no silent type change), writes nothing", async () => {
    const typed = { ...detail, steps: [{ key: "s", type: "task", task_slug: "t", inputs: { count: 3, shorts: false, cfg: { a: 1 }, text: "x" } }] };
    for (const [set, type] of [["count=5", "number"], ["shorts=false", "boolean"], ["cfg=1", "object"]]) {
      apiFetch.mockReset();
      apiFetch
        .mockResolvedValueOnce(json({ pipelines: [pl(8, { slug: "quiz", project_id: "pB" })], total: 1 }))
        .mockResolvedValueOnce(json(typed));
      const e = errs();
      await updateStep("quiz", { step: "s", set: [set!] });
      expect(apiFetch).toHaveBeenCalledTimes(2);
      expect(e[0]).toContain(`is a ${type}`);
      expect(process.exitCode).toBe(1);
      vi.restoreAllMocks();
      process.exitCode = 0;
    }
  });

  it("refuses --set on the model input when --model is also given", async () => {
    mockDetail();
    const e = errs();
    await updateStep("quiz", { step: "make", model: "m/2", set: ["model=x"] });
    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(e[0]).toContain("conflicts with --model");
    expect(process.exitCode).toBe(1);
  });

  it("--dry-run prints before/after and writes nothing", async () => {
    mockDetail();
    const lines = out();
    await updateStep("quiz", { step: "upload", set: ["description=new"], dryRun: true });
    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(lines.join("\n")).toContain("before: old text");
    expect(lines.join("\n")).toContain("after:  new");
  });

  it("show --inputs cuts long values at 200 chars", async () => {
    apiFetch
      .mockResolvedValueOnce(json({ pipelines: [pl(8, { slug: "quiz", project_id: "pB" })], total: 1 }))
      .mockResolvedValueOnce(json({ ...detail, steps: [{ key: "upload", type: "task", task_slug: "t", inputs: { description: "x".repeat(300) } }] }));
    const lines = out();
    await showPipeline("quiz", { inputs: true });
    const row = lines.find((l) => l.includes("description"))!;
    expect(row).toContain("x".repeat(200));
    expect(row).not.toContain("x".repeat(201));
    expect(row).toContain("+100 chars");
  });

  it("show --inputs --full prints the whole value, no marker", async () => {
    apiFetch
      .mockResolvedValueOnce(json({ pipelines: [pl(8, { slug: "quiz", project_id: "pB" })], total: 1 }))
      .mockResolvedValueOnce(json({ ...detail, steps: [{ key: "upload", type: "task", task_slug: "t", inputs: { description: "x".repeat(300), extra: { k: "y".repeat(300) } } }] }));
    const lines = out();
    await showPipeline("quiz", { inputs: true, full: true });
    const text = lines.join("\n");
    expect(text).toContain("x".repeat(300));
    expect(text).toContain("y".repeat(300));
    expect(text).not.toContain("chars)");
  });

  it("--full without --inputs is refused", async () => {
    const e = errs();
    await showPipeline("quiz", { full: true });
    expect(e[0]).toContain("--full needs --inputs");
    expect(process.exitCode).toBe(1);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("--set refuses a value with the truncation marker, writes nothing", async () => {
    const e = errs();
    await updateStep("quiz", { step: "upload", set: ["description=start... (+100 chars)"] });
    expect(e[0]).toContain("marker");
    expect(process.exitCode).toBe(1);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("--set --allow-marker lets a marker through", async () => {
    mockDetail();
    const lines = out();
    await updateStep("quiz", { step: "upload", set: ["description=a... (+5 chars)"], allowMarker: true, dryRun: true });
    expect(lines.join("\n")).toContain("after:  a... (+5 chars)");
  });
});

describe("pipelines show --inputs", () => {
  afterEach(() => { apiFetch.mockReset(); vi.restoreAllMocks(); process.exitCode = 0; });
  const detail = {
    ...pl(8, { slug: "pub", project_id: "pC" }),
    inputs: [{ name: "title", type: "text", label: "t", default: "", required: false }],
    steps: [
      { key: "write", type: "task", task_slug: "ptk-studio/text-generator-task", inputs: { model: "openrouter/x", prompt: "one line" } },
      { key: "post", type: "task", task_slug: "ptk-studio/post-task", inputs: { body: "line one\nline two", count: 3, api_key: "sk_live_abc", tags: ["a", "b"] } },
      { key: "empty", type: "task", task_slug: "ptk-studio/noop-task", inputs: {} },
    ],
  };
  const mockDetail = () => apiFetch
    .mockResolvedValueOnce(json({ pipelines: [pl(8, { slug: "pub", project_id: "pC" })], total: 1 }))
    .mockResolvedValueOnce(json(detail));

  it("prints each step's inputs: single line, multi-line indented, non-string as JSON, no inputs", async () => {
    mockDetail();
    const lines = out();
    await showPipeline("pub", { project: "pC", inputs: true });
    expect(lines).toContain("write · task · ptk-studio/text-generator-task");
    expect(lines).toContain("  model: openrouter/x");
    expect(lines).toContain("  prompt: one line");
    expect(lines).toContain("post · task · ptk-studio/post-task");
    expect(lines).toContain("  body: |");
    expect(lines).toContain("    line one");
    expect(lines).toContain("    line two");
    expect(lines).toContain("  count: 3");
    expect(lines).toContain('  tags: ["a","b"]');
    expect(lines).toContain("empty · task · ptk-studio/noop-task");
    expect(lines).toContain("  (no inputs)");
  });

  it("masks a secret-looking input in text output", async () => {
    mockDetail();
    const lines = out();
    await showPipeline("pub", { project: "pC", inputs: true });
    expect(lines).toContain("  api_key: ***masked***");
    expect(lines.join("\n")).not.toContain("sk_live_abc");
  });

  it("--step prints only that step", async () => {
    mockDetail();
    const lines = out();
    await showPipeline("pub", { project: "pC", inputs: true, step: "write" });
    expect(lines.some((l) => l.startsWith("post"))).toBe(false);
    expect(lines).toContain("write · task · ptk-studio/text-generator-task");
  });

  it("an unknown --step exits 1 and lists the step keys", async () => {
    mockDetail();
    out();
    const e = errs();
    await showPipeline("pub", { project: "pC", inputs: true, step: "nope" });
    expect(e[0]).toBe('Error: No step "nope" in this pipeline. Step keys: write, post, empty.');
    expect(process.exitCode).toBe(1);
  });

  it("--step without --inputs is refused before any request", async () => {
    const e = errs();
    await showPipeline("pub", { step: "write" });
    expect(e[0]).toBe("Error: --step needs --inputs.");
    expect(apiFetch).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
  });

  it("--json prints [{key, type, task, inputs}] with the stored inputs (masked only where secret)", async () => {
    mockDetail();
    const lines = out();
    await showPipeline("pub", { project: "pC", inputs: true, json: true, step: "write" });
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toEqual([
      { key: "write", type: "task", task: "ptk-studio/text-generator-task", inputs: { model: "openrouter/x", prompt: "one line" } },
    ]);
  });
});

describe("maskInputs", () => {
  it("masks by input name", () => {
    expect(maskInputs({ api_key: "x", YOUTUBE_TOKEN: "x", client_secret: "x" })).toEqual({
      api_key: "***masked***",
      YOUTUBE_TOKEN: "***masked***",
      client_secret: "***masked***",
    });
  });

  it("masks camelCase and separated secret names", () => {
    expect(maskInputs({ sessionToken: "x", accessToken: "x", clientSecret: "x", apiKey: "x", refreshToken: "x" })).toEqual({
      sessionToken: "***masked***",
      accessToken: "***masked***",
      clientSecret: "***masked***",
      apiKey: "***masked***",
      refreshToken: "***masked***",
    });
    expect(maskInputs({ "API-KEY": "x", user_credentials: "x", bearerValue: "x", cookies: "x" })).toEqual({
      "API-KEY": "***masked***",
      user_credentials: "***masked***",
      bearerValue: "***masked***",
      cookies: "***masked***",
    });
  });

  it("does not mask keywords, monkey, author, or description by name", () => {
    const inputs = { keywords: "a", monkey: "b", author: "c", description: "d" };
    expect(maskInputs(inputs)).toEqual(inputs);
  });

  it("masks by value prefix and PEM block", () => {
    expect(maskInputs({ a: "sk_live_x", b: "Bearer x", c: "-----BEGIN PRIVATE KEY-----\nxx" })).toEqual({
      a: "***masked***",
      b: "***masked***",
      c: "***masked***",
    });
  });

  it("masks nested objects and arrays", () => {
    expect(maskInputs({ cfg: { password: "p", list: ["ghp_abc", "ok"] } })).toEqual({
      cfg: { password: "***masked***", list: ["***masked***", "ok"] },
    });
  });

  it("does not mask model, description, keywords, monkey, or a template", () => {
    const inputs = {
      model: "openrouter/x",
      description: "hello",
      keywords: "a, b",
      monkey: "banana",
      song_title: "{{pipeline.inputs.api_key}}",
    };
    expect(maskInputs(inputs)).toEqual(inputs);
  });
});
